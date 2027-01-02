"""Contrôles structurels sans machines cibles. Python 3 + PyYAML."""
import subprocess
import unittest
from pathlib import Path
import yaml

ROOT = Path(__file__).resolve().parents[1]

class StructureTests(unittest.TestCase):
    def test_yaml(self):
        for p in ROOT.rglob("*.yml"):
            with self.subTest(p=p.relative_to(ROOT)):
                self.assertIsNotNone(yaml.safe_load(p.read_text()))

    def test_shell_syntax(self):
        for p in ROOT.rglob("*.sh"):
            with self.subTest(p=p.relative_to(ROOT)):
                subprocess.run(["bash", "-n", str(p)], check=True)

    def test_inventory(self):
        data = yaml.safe_load((ROOT / "inventory/hosts.example.yml").read_text())
        self.assertFalse(data["all"]["vars"]["fleet_confirm_real"])
        edge = data["all"]["children"]["edge"]["children"]
        self.assertEqual(len(edge["canary"]["hosts"]), 1)
        self.assertEqual(len(edge["stable"]["hosts"]), 2)
        for group, items in edge.items():
            for node in items["hosts"].values():
                self.assertEqual(node["fleet_group"], group)

    def test_lab_only(self):
        self.assertIn("lab/agent.sh", (ROOT / "lab.yml").read_text())
        self.assertNotIn("lab/agent.sh", (ROOT / "site.yml").read_text())
        self.assertIn('127.0.0.1:19090', (ROOT / "lab/compose.yml").read_text())
        self.assertIn('127.0.0.1:13000', (ROOT / "lab/compose.yml").read_text())
        self.assertIn("fleet_confirm_real", (ROOT / "site.yml").read_text())

    def test_integration_contract(self):
        data = yaml.safe_load((ROOT / "inventory/hosts.example.yml").read_text())
        variables = data["all"]["vars"]
        self.assertTrue(variables["fleet_generate_targets"])
        self.assertFalse(variables["fleet_confirm_agent_signature_verification"])
        self.assertEqual(variables["fleet_desired_url"], "https://raw.githubusercontent.com/mak-kr/fleetci/fleet-state/fleet/desired.json")
        self.assertIn("alerts.yml", variables["fleet_monitoring_files"])
        self.assertNotIn("targets/nodes.yml", variables["fleet_monitoring_files"])
        self.assertEqual(variables["fleet_app_port"], 3000)
        play = yaml.safe_load((ROOT / "monitor-integration-lab.yml").read_text())[0]
        self.assertEqual(play["vars"]["fleet_monitoring_files"], variables["fleet_monitoring_files"])
        template = (ROOT / "roles/monitoring/templates/nodes.yml.j2").read_text()
        for value in ("fleet_publish_host", "fleet_app_port", "fleet_group", "groups['edge']"):
            self.assertIn(value, template)

    def test_agent_runtime_contract(self):
        defaults = yaml.safe_load((ROOT / "roles/node/defaults/main.yml").read_text())
        self.assertRegex(defaults["fleet_nodejs_version"], r"^v22[.][0-9]+[.][0-9]+$")
        self.assertEqual(set(defaults["fleet_nodejs_sha256"]), {"x64", "arm64"})
        for digest in defaults["fleet_nodejs_sha256"].values():
            self.assertRegex(digest, r"^[a-f0-9]{64}$")
        self.assertEqual(set(defaults["fleet_agent_files"]), {
            "agent.sh", "package.json", "src/agent.js", "src/decision.js", "src/docker.js"
        })
        service = (ROOT / "roles/node/templates/fleet-agent.service.j2").read_text()
        for name in ("FLEET_DESIRED_URL", "FLEET_PUBLISH_HOST", "FLEET_APP_PORT", "FLEET_GROUP_PATH"):
            self.assertIn(name, service)
        self.assertFalse(defaults["fleet_confirm_agent_signature_verification"])

    def test_no_secret_files(self):
        for p in ROOT.rglob("*"):
            if p.is_file():
                self.assertNotIn(p.name, {"secrets.env", ".env", "lab-ssh", "monitor.env"})
                self.assertNotIn(p.suffix, {".key", ".pem"})

if __name__ == "__main__":
    unittest.main(verbosity=2)

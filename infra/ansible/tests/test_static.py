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

    def test_no_secret_files(self):
        for p in ROOT.rglob("*"):
            if p.is_file():
                self.assertNotIn(p.name, {"secrets.env", ".env", "lab-ssh", "monitor.env"})
                self.assertNotIn(p.suffix, {".key", ".pem"})

if __name__ == "__main__":
    unittest.main(verbosity=2)

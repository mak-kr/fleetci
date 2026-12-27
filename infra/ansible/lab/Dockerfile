FROM ubuntu:22.04
ENV DEBIAN_FRONTEND=noninteractive
RUN apt-get update && apt-get install -y --no-install-recommends \
    openssh-server sudo python3 python3-apt ca-certificates openssl curl jq \
    && rm -rf /var/lib/apt/lists/* \
    && useradd -m -s /bin/bash fleetadmin \
    && echo 'fleetadmin ALL=(ALL) NOPASSWD:ALL' > /etc/sudoers.d/fleetadmin \
    && chmod 0440 /etc/sudoers.d/fleetadmin \
    && mkdir -p /run/sshd /home/fleetadmin/.ssh \
    && chown -R fleetadmin:fleetadmin /home/fleetadmin/.ssh \
    && chmod 0700 /home/fleetadmin/.ssh \
    && rm -f /etc/ssh/ssh_host_*_key*
COPY lab-user.pub /home/fleetadmin/.ssh/authorized_keys
RUN chown fleetadmin:fleetadmin /home/fleetadmin/.ssh/authorized_keys \
    && chmod 0600 /home/fleetadmin/.ssh/authorized_keys
CMD ["/bin/sh", "-c", "ssh-keygen -A && exec /usr/sbin/sshd -D -e -o PasswordAuthentication=no -o KbdInteractiveAuthentication=no -o PermitRootLogin=no"]

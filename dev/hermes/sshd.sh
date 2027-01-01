#!/bin/sh
# The SSH server of the scenario reaching the gateway over SSH, on 127.0.0.1:19135: a user, talari, with the gateway's
# uid so Hermes' home reads as the gateway's own, hermes on its PATH as the installer leaves it, and the key
# gateway.sh made.
set -eu
groupadd -o -g "$HERMES_GID" talari
# Its home holds Hermes' (mounted there): made by hand, never walked through.
useradd -o -u "$HERMES_UID" -g "$HERMES_GID" -M -d /home/talari -s /bin/sh -p '*' talari
mkdir -p /home/talari/.ssh /home/talari/.local/bin
cp /keys/id_ed25519.pub /home/talari/.ssh/authorized_keys
ln -s /opt/hermes/.venv/bin/hermes /home/talari/.local/bin/hermes
chmod 755 /home/talari
chown talari:talari /home/talari /home/talari/.ssh /home/talari/.ssh/authorized_keys /home/talari/.local /home/talari/.local/bin
chmod 700 /home/talari/.ssh && chmod 600 /home/talari/.ssh/authorized_keys
exec /usr/sbin/sshd -D -e -p 19135 -o ListenAddress=127.0.0.1 -o PasswordAuthentication=no -o KbdInteractiveAuthentication=no \
  -o PermitRootLogin=no -o AllowTcpForwarding=local -o AllowUsers=talari

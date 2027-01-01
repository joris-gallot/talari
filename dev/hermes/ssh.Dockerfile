# The Hermes image with an SSH server, for the scenario that reaches the gateway over SSH as a user's server is. Its
# host key is made here, so it stays the same while the image does. compose.yml gives the Hermes image.
ARG HERMES_IMAGE
FROM ${HERMES_IMAGE}
RUN apt-get update && apt-get install -y --no-install-recommends openssh-server && rm -rf /var/lib/apt/lists/* \
  && mkdir -p /run/sshd && ssh-keygen -A

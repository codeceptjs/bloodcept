FROM ubuntu:24.04
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl git clang lld fonts-liberation fonts-dejavu-core tar gzip findutils
ARG UID=1000
ARG GID=1000
RUN userdel -r ubuntu 2>/dev/null || true; groupadd -g $GID dev && useradd -m -u $UID -g $GID dev
USER dev
WORKDIR /tmp
RUN curl -fsSL --proto '=https' -o install https://raw.githubusercontent.com/anomalyco/blood/v0.0.21/tools/install/install.sh \
 && echo '56f2d69efbca86a911f67daf073b426152a68a7cae29757f5aa83f20b8008a10  install' | sha256sum -c - \
 && sh install --version 0.0.21
ENV PATH=/home/dev/.blood/bin:/usr/local/bin:/usr/bin:/bin
WORKDIR /src

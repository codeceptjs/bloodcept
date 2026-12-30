# Continuous integration

The program is the only thing to install, apart from fonts. If tests use packages from npm, run `npm ci` before them.

![With Node and Playwright: install the packages, download a browser, run. With bloodcept: download one file, run.](images/setup.svg)

The commands on this page were tried on Linux x86-64 with a program built locally, those of the workflows in the `ubuntu:24.04` image. The workflows themselves have not been run on GitHub or GitLab, because [there is no release yet](../../README.md#install).

For Arm64 machines, replace `linux-x64` with `linux-arm64`.

## GitHub Actions

```yaml
name: Tests
on: [push, pull_request]

jobs:
  test:
    runs-on: ubuntu-24.04
    timeout-minutes: 15
    steps:
      - uses: actions/checkout@v7
      - name: Install bloodcept
        run: |
          sudo apt-get update -qq
          sudo apt-get install -y -qq fonts-liberation
          curl -fsSL https://github.com/codeceptjs/bloodcept/releases/latest/download/bloodcept-linux-x64.tar.gz | sudo tar -xz --no-same-owner -C /usr/local/bin bloodcept
      # Start your application here, unless the tests use a deployed one.
      - run: bloodcept run
      - uses: actions/upload-artifact@v7
        if: failure()
        with:
          name: output
          path: output
```

`output` is the output directory of the CodeceptJS config. It has the screenshots of failed tests. Keep a time limit on the job, in case a run [hangs](limitations.md#known-problem).

### Several jobs

`run-workers` does not work, but `--shard` divides the test files among jobs. Add this to the job:

```yaml
    strategy:
      fail-fast: false
      matrix:
        shard: [1, 2, 3, 4]
```

and run `bloodcept run --shard ${{ matrix.shard }}/4`. Give every job's artifact its own name, for example `output-${{ matrix.shard }}`.

## GitLab CI

```yaml
test:
  image: ubuntu:24.04
  parallel: 2
  timeout: 15 minutes
  before_script:
    - apt-get update -qq
    - apt-get install -y -qq --no-install-recommends ca-certificates curl fonts-liberation
    - curl -fsSL https://github.com/codeceptjs/bloodcept/releases/latest/download/bloodcept-linux-x64.tar.gz | tar -xz --no-same-owner -C /usr/local/bin bloodcept
  script:
    - bloodcept run --shard $CI_NODE_INDEX/$CI_NODE_TOTAL -p junitReporter
  artifacts:
    when: always
    paths:
      - output
    reports:
      junit: output/report.xml
```

## Docker

```dockerfile
FROM ubuntu:24.04
RUN apt-get update \
 && apt-get install -y --no-install-recommends ca-certificates curl fonts-liberation \
 && rm -rf /var/lib/apt/lists/*
RUN curl -fsSL https://github.com/codeceptjs/bloodcept/releases/latest/download/bloodcept-linux-x64.tar.gz \
  | tar -xz --no-same-owner -C /usr/local/bin bloodcept
WORKDIR /tests
ENTRYPOINT ["bloodcept"]
CMD ["run"]
```

The image is about 200 MB. It needs no extra privileges or shared memory settings.

```sh
docker build -t bloodcept .
docker run --rm --network host --user "$(id -u):$(id -g)" -v "$PWD:/tests" bloodcept
docker run --rm --network host --user "$(id -u):$(id -g)" -v "$PWD:/tests" bloodcept run --grep @smoke
```

`--network host` lets the tests reach an application on `localhost` of a Linux host. Without `--user` the files in the output directory belong to root.

The base image needs glibc, so Alpine does not work. If you publish the image, extract `NOTICES.txt` from the archive into it as well.

## A fixed version

`releases/latest` changes with every release. For repeatable runs name one, here `v0.1.0` as an example, and check the file:

```sh
base=https://github.com/codeceptjs/bloodcept/releases/download/v0.1.0
curl -fsSLO $base/bloodcept-linux-x64.tar.gz
curl -fsSLO $base/SHA256SUMS
sha256sum --check --ignore-missing SHA256SUMS
tar -xzf bloodcept-linux-x64.tar.gz bloodcept
```

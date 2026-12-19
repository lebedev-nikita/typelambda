set dotenv-load

default: check test

fmt:
  vp fmt

check:
  vp check
  /opt/homebrew/bin/node node_modules/.bin/fallow dead-code --fail-on-issues

test:
  vp test run

typebench:
  vp exec tsc --noEmit --extendedDiagnostics

pack:
  vp pack

ci: check test pack

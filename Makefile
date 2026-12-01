UUID := mouse-tickler@dicostanzo.com
ZIP  := build/$(UUID).shell-extension.zip
SRC  := $(wildcard src/*.js src/metadata.json src/schemas/*.xml)

.PHONY: pack test-unit test-shell shexli demo clean

pack: $(ZIP)

$(ZIP): $(SRC)
	@mkdir -p build
	gnome-extensions pack src --force --out-dir build \
		--extra-source=detector.js --extra-source=sprite.js

# Light: plain gjs, seconds. Safe to run any time.
test-unit:
	gjs -m tests/detector_test.js

# Heavy: headless gnome-shell (docs/design/05-dev-and-test-plan.md §1).
# Verdict is the script's own RESULT line: the shell's exit code also
# reflects unrelated perf-helper teardown races.
test-shell: $(ZIP)
	@rm -f build/test-shell.log
	-tests/spikes/run-spike.sh tests/shell/shake.js build/test-shell.log $(ZIP)
	@grep -E '^(FAIL|RESULT)' build/test-shell.log
	@grep -q '^RESULT OK' build/test-shell.log

# Light: the EGO review linter on the packed zip. The first run makes a
# project-local .venv from hash-pinned wheels (tools/shexli-requirements.txt)
# with the system pip; nothing is installed outside the repo.
SHEXLI := .venv/bin/shexli
$(SHEXLI): tools/shexli-requirements.txt
	python3 -m venv --without-pip .venv
	python3 -m pip --python .venv/bin/python install --require-hashes \
		--only-binary :all: --no-deps -r $<
	@touch $@

shexli: $(SHEXLI) $(ZIP)
	$(SHEXLI) $(ZIP)

# Heavy: README GIF and EGO still. Records a scripted shake in a headless
# gnome-shell (tests/shell/demo.js), then crops and encodes it
# (tests/demo-gif.sh; needs ffmpeg and ImageMagick 7).
demo: $(ZIP)
	@rm -rf build/demo && mkdir -p build/demo
	-MT_DEMO_DIR=$(CURDIR)/build/demo \
		tests/spikes/run-spike.sh tests/shell/demo.js build/demo/shell.log $(ZIP)
	@grep -E '^(DEMO|RESULT|SETUP)' build/demo/shell.log || true
	@grep -q '^RESULT OK' build/demo/shell.log
	tests/demo-gif.sh build/demo docs/img/demo.gif docs/img/demo.png

clean:
	rm -rf build

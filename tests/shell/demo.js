// Demo capture: runs inside a headless gnome-shell with the extension enabled
// (make demo). Shakes a virtual pointer while taking screenshots, and writes
// frame-NNNN.png plus frames.txt ("index ms scale" per line) to $MT_DEMO_DIR.
// tests/demo-gif.sh turns them into the README GIF and the EGO still.
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Shell from 'gi://Shell';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as Scripting from 'resource:///org/gnome/shell/ui/scripting.js';

export const METRICS = {};
const UUID = 'mouse-tickler@dicostanzo.com';
const CX = 640, CY = 360, AMP = 120, HZ = 4;
const SX = CX - 40, SY = CY + 30;      // start and end point, so the GIF loops
const SHAKE_MS = 1500;                 // whole cycles at HZ: ends where it began
const IDLE_MS = 600;

const now = () => GLib.get_monotonic_time();
let dev;

async function moveTo(x, y) {
    dev.notify_absolute_motion(now(), x, y);
    await Scripting.sleep(8);
}

function scaleNow() {
    const e = Main.extensionManager.lookup(UUID)?.stateObj;
    return e?._active ? e._overlay.actor.scale_x : 1;
}

async function screenshot(path) {
    const stream = Gio.File.new_for_path(path).replace(null, false, Gio.FileCreateFlags.NONE, null);
    const shot = new Shell.Screenshot();
    await new Promise((res, rej) => shot.screenshot(true, stream, (o, r) => {
        try {
            o.screenshot_finish(r);
            res();
        } catch (e) {
            rej(e);
        }
    }));
    stream.close(null);
}

// Screenshots back to back until stop() is called; resolves to the frame list.
function startCapture(dir) {
    let running = true;
    const frames = [];
    const t0 = now();
    const done = (async () => {
        while (running) {
            const i = frames.length;
            const ms = (now() - t0) / 1000;
            const scale = scaleNow();
            await screenshot(`${dir}/frame-${String(i).padStart(4, '0')}.png`);
            frames.push(`${i} ${ms.toFixed(1)} ${scale.toFixed(3)}`);
        }
        return frames;
    })();
    return {stop: () => {
        running = false;
        return done;
    }};
}

export async function run() {
    const dir = GLib.getenv('MT_DEMO_DIR');
    if (!dir)
        throw new Error('MT_DEMO_DIR is not set');
    await Scripting.sleep(1000);
    if (Main.overview.visible)
        Main.overview.hide();
    dev = Clutter.get_default_backend().get_default_seat()
        .create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
    // A new virtual device drops its first motion event, so wait and move twice.
    await Scripting.sleep(200);
    await moveTo(SX - 1, SY + 1);
    await moveTo(SX, SY);
    await Scripting.sleep(500);
    const [px, py] = global.get_pointer();
    if (Math.abs(px - SX) > 1 || Math.abs(py - SY) > 1)
        throw new Error(`pointer at ${px},${py}, not at the start position`);
    if (!Main.extensionManager.lookup(UUID)?.stateObj)
        throw new Error('extension not enabled');

    const cap = startCapture(dir);
    // Idle, approach, shake, rest, go back the same way, idle: the last frame
    // matches the first, so the GIF loops without a jump.
    const approach = k => moveTo(SX + (CX - SX) * k / 20, SY + (CY - SY) * k / 20);
    await Scripting.sleep(IDLE_MS);
    for (let k = 1; k <= 20; k++)
        await approach(k);
    await Scripting.sleep(300);
    const t0 = now();
    for (let el = 0; el < SHAKE_MS; el = (now() - t0) / 1000)
        await moveTo(CX + AMP * Math.sin(2 * Math.PI * HZ * el / 1000), CY);
    await moveTo(CX, CY);
    const t1 = now();
    while (scaleNow() > 1 && now() - t1 < 4e6)
        await Scripting.sleep(20);
    await Scripting.sleep(400);
    for (let k = 19; k >= 0; k--)
        await approach(k);
    await Scripting.sleep(IDLE_MS);
    const frames = await cap.stop();

    GLib.file_set_contents(`${dir}/frames.txt`, `${frames.join('\n')}\n`);
    const peak = Math.max(...frames.map(l => Number(l.split(' ')[2])));
    print(`DEMO frames=${frames.length} peak-scale=${peak.toFixed(2)}`);
    print('RESULT OK');
}

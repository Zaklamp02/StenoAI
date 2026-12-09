#!/usr/bin/env node
// Stand-in for steno-callwatch (custom/callwatch-helper) in e2e: prints a
// Zoom call of two, Ana Ruiz talking, every 200 ms until stdin closes, in the
// helper's JSON-line contract. Pointed at by STENOAI_CALLWATCH_PATH.
const line = () => JSON.stringify({
  t: Date.now(),
  app: 'us.zoom.xos',
  windows: [{ id: 'zm.meeting.window.main', tree: { r: 'AXWindow', k: [
    { r: 'AXTabGroup', d: 'Ana Ruiz, Computer audio unmuted, Video on, Active speaker' },
    { r: 'AXTabGroup', d: 'E2E Me, Computer audio muted, Video on' },
    { r: 'AXOutline', d: 'Participants list', k: [{ r: 'AXRow', k: [{ r: 'AXStaticText', v: 'E2E Me (me)' }] }] },
  ] } }],
});
const timer = setInterval(() => process.stdout.write(line() + '\n'), 200);
process.stdin.on('end', () => { clearInterval(timer); process.exit(0); });
process.stdin.resume();

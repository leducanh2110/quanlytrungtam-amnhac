// One request at a time. Completion schedules the next poll, so slow networks
// cannot accumulate overlapping requests. A false result ends automatic polling.
export function createPoller(task, { interval = 5000, visible = () => true, timeout = 15000 } = {}) {
  let stopped = false, timer, controller, running, repeat = false;
  const run = (force = false) => {
    if (stopped || !visible()) return Promise.resolve();
    if (running) { repeat ||= force; return running; }
    clearTimeout(timer); repeat = false;
    controller = new AbortController();
    const signal = controller.signal;
    running = Promise.resolve().then(() => stopped || signal.aborted ? false : task({ signal, timeout })).catch(() => undefined).then(result => {
      running = null; controller = null;
      if (!stopped && visible() && (repeat || result !== false)) {
        const delay = repeat ? 0 : interval; repeat = false;
        timer = setTimeout(() => run(), delay);
      }
      return result;
    });
    return running;
  };
  return { start: (immediate = true) => immediate ? run() : (timer = setTimeout(() => run(), interval)), refresh: () => run(true),
    pause() { clearTimeout(timer); controller?.abort(); },
    stop() { stopped = true; clearTimeout(timer); controller?.abort(); } };
}

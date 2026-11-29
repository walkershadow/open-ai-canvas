// go test -json includes both package and test events; only test terminal events
// are counted. Parent tests and subtests remain separate, explicitly named rows.
export function summarizeGoTests(output) {
    const tests = new Map();
    for (const line of output.split(/\r?\n/)) {
        let event;
        try { event = JSON.parse(line); } catch { continue; }
        if (!event.Package || !event.Test || !["pass", "fail", "skip"].includes(event.Action)) continue;
        tests.set(`${event.Package}/${event.Test}`, { package: event.Package, test: event.Test, action: event.Action });
    }
    const rows = [...tests.values()];
    return {
        pass: rows.filter((row) => row.action === "pass").length,
        fail: rows.filter((row) => row.action === "fail").length,
        skip: rows.filter((row) => row.action === "skip").length,
        skipped: rows.filter((row) => row.action === "skip"),
    };
}

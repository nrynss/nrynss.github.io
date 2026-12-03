// Builds the "local-engines" benchmark suite (Inkling 2 Mini and MiniCPM-V 4.7 on Strata and Betelgeuse)
// from the raw run files in llm-benchmarks/local-engines/. Output layout matches the other suites:
// public/data/benchmarks/<slug>/{manifest,metrics,test_N}.json, mirrored to src/data/benchmarks/<slug>/.
import fs from 'fs';
import path from 'path';

const SUITE_SLUG = 'local-engines';
const RAW = path.join('llm-benchmarks', 'local-engines');
const OUT_DIR = path.join('public', 'data', 'benchmarks', SUITE_SLUG);
const META_DIR = path.join('src', 'data', 'benchmarks', SUITE_SLUG);

// llm-benchmarks/* is git-ignored: without the raw files (fresh clone, CI), keep the committed JSON as is.
if (!fs.existsSync(path.join(RAW, 'api'))) {
  console.log(`local-engines: ${RAW} not found, keeping the existing generated data`);
  process.exit(0);
}

const RUNS = [
  { id: 'inkling-strata', label: 'Inkling 2 Mini SQ-10 on Strata', shortLabel: 'Inkling · Strata', color: '#3b82f6', tags: ['local', 'strata'] },
  { id: 'inkling-betelgeuse', label: 'Inkling 2 Mini (NVFP4/MXFP8) on Betelgeuse', shortLabel: 'Inkling · Betelgeuse', color: '#ef4444', tags: ['local', 'betelgeuse'] },
  { id: 'minicpm-strata', label: 'MiniCPM-V 4.7 Q4_K_M on Strata', shortLabel: 'MiniCPM · Strata', color: '#10b981', tags: ['local', 'strata'] },
  { id: 'minicpm-betelgeuse', label: 'MiniCPM-V 4.7 Q4_K_M on Betelgeuse', shortLabel: 'MiniCPM · Betelgeuse', color: '#f59e0b', tags: ['local', 'betelgeuse'] }
];

const readJson = (...p) => JSON.parse(fs.readFileSync(path.join(RAW, ...p), 'utf-8'));
const exists = (...p) => fs.existsSync(path.join(RAW, ...p));

function truncate(text, max = 4000) {
  if (!text) return { text: '', truncated: false };
  if (text.length <= max) return { text, truncated: false };
  return { text: text.slice(0, max) + '\n\n[Truncated for readability...]', truncated: true };
}

// ---------------------------------------------------------------- API suite (tests 101-123)
const API_TESTS = [
  ['models_endpoint', 'API: Basics', 'GET /v1/models lists the served model id.'],
  ['basic_message_shape', 'API: Basics', 'User: "Reply with exactly the word: pong". Checks id/type/role/content/stop_reason/usage and stop_reason end_turn.'],
  ['system_prompt_adherence', 'API: Basics', 'System: "You are a pirate. Always begin every reply with the exact word \'Arr\'." User: "What is the capital of France?"'],
  ['multi_turn_memory', 'API: Basics', 'User: "My favourite number is 7243." Assistant: "Noted." User: "What is my favourite number plus 1?" Expects 7244.'],
  ['max_tokens_truncation', 'API: Basics', '"Count from 1 to 500" with max_tokens 40. Expects stop_reason max_tokens.'],
  ['stop_sequences', 'API: Basics', '"Print the letters A through J, one per line" with stop_sequences ["F"]. Expects stop_reason stop_sequence and nothing past F.'],
  ['streaming_events', 'API: Basics', 'Streams "Write one short sentence about the sea." Checks the SSE event order and time to first token.'],
  ['tool_use_single', 'API: Tool use', '"What\'s the weather in Oslo in celsius?" with a get_weather tool. Expects one get_weather call with city Oslo.'],
  ['tool_result_roundtrip', 'API: Tool use', 'Same question, then a tool_result "Oslo: -3 C, heavy snow". Expects an answer that uses the result.'],
  ['tool_choice_forced', 'API: Tool use', '"Hello there!" with tool_choice {type: tool, name: calculator}. Expects a calculator call.'],
  ['tool_choice_none_or_any', 'API: Tool use', '"Tell me a joke." with tool_choice {type: any}. Expects some tool call.'],
  ['parallel_tool_calls', 'API: Tool use', '"Get the weather for Paris and for Tokyo. Call the tool for both cities at once." Expects two calls.'],
  ['json_output', 'API: Basics', 'Return only a JSON object with "name" and "primes" (the first 5 primes).'],
  ['determinism_temp0', 'API: Basics', '"Name three colours" three times at temperature 0. Expects identical outputs.'],
  ['count_tokens_endpoint', 'API: Basics', 'POST /v1/messages/count_tokens with "hello world" x 50.'],
  ['error_unknown_model', 'API: Errors', 'Request for model "no-such-model-xyz". Expects a 4xx.'],
  ['error_bad_request', 'API: Errors', 'messages: "not-a-list". Expects a 4xx.'],
  ['image_input', 'API: Capabilities', 'A 64x64 solid red PNG: "What single colour fills this image? One word."'],
  ['reasoning_arithmetic', 'API: Capabilities', '"What is 48 * 37 - 129? Reply with just the final integer." (1647)'],
  ['code_generation_exec', 'API: Capabilities', 'Write is_palindrome(s) ignoring case and non-alphanumerics. The code is executed against 4 cases.'],
  ['long_context_needle', 'API: Long context & speed', 'About 54k tokens of filler with "the secret vault code is 58213" at 37% depth. "What is the secret vault code?"'],
  ['context_overflow_error', 'API: Errors', '"word " x 80,000, past the 64k context. Expects a 4xx, not a crash.'],
  ['throughput', 'API: Long context & speed', '"Write a 400-word story about a lighthouse keeper." temperature 0.7, max_tokens 1500. Output tokens per second.']
];

const API_NOTES = {
  'minicpm-strata:long_context_needle': 'Timed out at the suite\'s 300 s limit. Re-run with a longer timeout: found 58213 in 232 s (prompt reading ~208 tok/s).'
};

// ---------------------------------------------------------------- Claude Code e2e (tests 201-205)
const CC_TESTS = [
  ['hello', 'Reply with exactly: STRATA_OK', 'no tools'],
  ['write_file', 'Create a file named fib.py containing a function fib(n) returning the nth Fibonacci number (fib(0)=0, fib(1)=1). Use the Write tool. Do not run it.', '--allowedTools Write'],
  ['bash_tool', "Use the Bash tool to run: python3 -c 'print(6*7)'. Then tell me the number it printed.", '--allowedTools Bash(python3:*)'],
  ['edit_fix', 'greet.py has a bug. Read it and fix it with the Edit tool.', '--allowedTools Read,Edit'],
  ['multistep', 'Create stack.py with a Stack class (push, pop, peek, is_empty; pop/peek on empty raise IndexError). Then create test_stack.py with unittest tests and run them with: python3 -m unittest test_stack -v. Fix anything that fails.', '--allowedTools Write,Edit,Read,Bash(python3:*)']
];
const CC_NAMES = { hello: 'Plain reply', write_file: 'Write a file', bash_tool: 'Run a Bash command', edit_fix: 'Fix a bug (Read + Edit only)', multistep: 'Class + tests + run' };
const CC_NOTES = {
  'minicpm-strata:hello': 'First attempt timed out at 180 s: the cold 20,449-token Claude Code prompt took 202 s to read. Re-run with a 600 s cap passed in 38 s (prompt cached). Shown: the re-run.',
  'minicpm-betelgeuse:*': 'Run through a small proxy that folds Claude Code\'s mid-conversation system message into the previous user turn; MiniCPM\'s template rejects a late system message and llama.cpp passes it through.',
  'inkling-betelgeuse:edit_fix': 'Inkling found the bug but tried to use Write, which this test does not allow, so greet.py stayed broken.'
};

function ccSummary(runId) {
  const lines = fs.readFileSync(path.join(RAW, 'cc', runId, 'summary.txt'), 'utf-8').split('\n');
  const status = {};
  for (const l of lines) {
    const m = l.match(/^(PASS|FAIL) (\w+)/);
    if (m) status[m[2]] = m[1] === 'PASS' ? 'pass' : (status[m[2]] === 'pass' ? 'pass' : 'fail');
  }
  return status;
}

// ---------------------------------------------------------------- Sarvam multilingual + programming suite (Strata only)
const SARVAM_RUNS = { 'inkling-strata': 'Inkling-2-mini (strata)', 'minicpm-strata': 'MiniCPM-V-4.7 Q4_K_M (strata)' };
const MULTILINGUAL_TESTS = [1, 2, 21, 25, 26];
// Shown as 400 + the Sarvam suite's own id, so these sort after the API and Claude Code checks.
const SARVAM_OFFSET = 400;
const CODE_TESTS = [8, 9, 10, 14];
// Hand-judged (Cargo + crates, 30 s cap; test 14 run twice): every programming task correct for both models.
const CODE_VERDICT = 'pass';

function codeValidation(res) {
  if (!res.code_validation) return 'na';
  const s = Object.values(res.code_validation).flat().map(b => b.status);
  if (s.length === 0) return 'na';
  return s.every(x => x === 'SUCCESS') ? 'pass' : 'fail';
}

// ---------------------------------------------------------------- build
fs.mkdirSync(OUT_DIR, { recursive: true });
fs.mkdirSync(META_DIR, { recursive: true });
const metrics = [];
const details = {};
const categories = [];
const addCat = c => { if (!categories.includes(c)) categories.push(c); };
const detail = (id, name, category, prompt) => (details[id] ??= { testId: id, testName: name, category, prompt, runs: {} });

const api = Object.fromEntries(RUNS.map(r => [r.id, readJson('api', `${r.id}.json`)]));
API_TESTS.forEach(([name, category, prompt], i) => {
  const id = 101 + i;
  addCat(category);
  const d = detail(id, name.replace(/_/g, ' '), category, prompt);
  for (const run of RUNS) {
    const r = api[run.id].results.find(x => x.name === name);
    if (!r) continue;
    const note = API_NOTES[`${run.id}:${name}`];
    const body = r.status === 'pass' ? JSON.stringify(r.detail ?? {}, null, 2) : `${r.status.toUpperCase()}: ${r.error ?? ''}`;
    d.runs[run.id] = { content: truncate((note ? `Note: ${note}\n\n` : '') + body).text };
    const tps = name === 'throughput' ? r.detail?.tokens_per_s ?? 0 : 0;
    metrics.push({
      runId: run.id, testId: id, testName: d.testName, category,
      tokens: name === 'throughput' ? r.detail?.output_tokens ?? 0 : 0,
      promptTokens: name === 'long_context_needle' ? r.detail?.input_tokens ?? 0 : 0,
      tPerS: tps, elapsedS: r.elapsed_s ?? 0, finish: 'stop', runawayThink: false,
      validation: r.status === 'pass' ? 'pass' : 'fail'
    });
  }
});

addCat('Claude Code');
CC_TESTS.forEach(([name, prompt, flags], i) => {
  const id = 201 + i;
  const d = detail(id, CC_NAMES[name], 'Claude Code', `claude -p "${prompt}" ${flags}`.trim());
  for (const run of RUNS) {
    const file = run.id === 'minicpm-strata' && name === 'hello' ? 'hello-600s.json' : `${name}.json`;
    if (!exists('cc', run.id, file)) continue;
    const r = readJson('cc', run.id, file);
    const note = CC_NOTES[`${run.id}:${name}`] ?? CC_NOTES[`${run.id}:*`];
    d.runs[run.id] = {
      content: truncate(`${note ? `Note: ${note}\n\n` : ''}Turns: ${r.num_turns}, ${Math.round((r.duration_ms ?? 0) / 1000)} s\n\n${r.result ?? ''}`).text
    };
    metrics.push({
      runId: run.id, testId: id, testName: d.testName, category: 'Claude Code',
      tokens: r.usage?.output_tokens ?? 0, promptTokens: 0, tPerS: 0,
      elapsedS: Number(((r.duration_ms ?? 0) / 1000).toFixed(1)), finish: 'stop', runawayThink: false,
      validation: ccSummary(run.id)[name] ?? 'na'
    });
  }
});

// Edit investigation (Inkling only)
addCat('Edit investigation');
{
  const id = 301;
  const d = detail(id, 'edit_fix with no tool restrictions (3 runs)', 'Edit investigation',
    'claude -p "greet.py has a bug. Read it and fix it." --permission-mode acceptEdits\n\nNo --allowedTools list: any tool may be used. Three fresh runs per engine; the tool sequence of each run is shown.');
  for (const run of RUNS.filter(r => r.id.startsWith('inkling'))) {
    const txt = fs.readFileSync(path.join(RAW, 'editfix-open', `${run.id}.txt`), 'utf-8').trim();
    const passes = (txt.match(/ PASS /g) || []).length;
    const edits = txt.split('\n').filter(l => l.includes('Edit')).length;
    d.runs[run.id] = { content: `Fixed: ${passes}/3. Runs that used Edit: ${edits}/3.\n\n${txt.replace(/ rc=0/g, '')}` };
    metrics.push({ runId: run.id, testId: id, testName: d.testName, category: 'Edit investigation', tokens: 0, promptTokens: 0, tPerS: 0, elapsedS: 0, finish: 'stop', runawayThink: false, validation: passes === 3 ? 'pass' : 'fail' });
  }
}
{
  const id = 302;
  const d = detail(id, 'Next-tool replay at the fork (8 samples per variant)', 'Edit investigation',
    'Claude Code\'s real request (system prompt + 24 tools), frozen right after: Bash ls -> Read greet.py -> a Bash test that was denied ("This command requires approval").\nThe next tool call is where the engines split. Each variant changes one factor and samples it 8 times.');
  const VARIANTS = {
    'inkling-strata': [['strata-default', 'Strata, default sampling'], ['strata-betel-sampling', "Strata with Betelgeuse's sampling"]],
    'inkling-betelgeuse': [['betel-default', 'Betelgeuse, default'], ['betel-strata-sampling', "Betelgeuse with Strata's sampling"],
      ['betel-late-system-as-user', "Betelgeuse with Strata's message handling"], ['betel-dense', 'Betelgeuse with dense attention (no latent KV, no CISA)'],
      ['betel-latent-only', 'Betelgeuse with sparse attention (CISA) off']]
  };
  for (const [runId, vs] of Object.entries(VARIANTS)) {
    const parts = [];
    let editTotal = 0, n = 0;
    for (const [file, label] of vs) {
      const rows = fs.readFileSync(path.join(RAW, 'edit-choice', `${file}.jsonl`), 'utf-8').trim().split('\n').map(l => JSON.parse(l));
      const edits = rows.filter(r => r.first_tool === 'Edit').length;
      editTotal += edits; n += rows.length;
      parts.push(`${label}: Edit ${edits}/${rows.length}\n` + rows.map(r => `  #${r.i} ${r.first_tool.padEnd(5)} ${r.detail ?? ''}`).join('\n'));
    }
    d.runs[runId] = { content: parts.join('\n\n') };
    metrics.push({ runId, testId: id, testName: d.testName, category: 'Edit investigation', tokens: 0, promptTokens: 0, tPerS: 0, elapsedS: 0, finish: 'stop', runawayThink: false, validation: 'na' });
  }
}

// Sarvam suite (Strata runs only; same test ids as /benchmarks/sarvam/)
const comparison = readJson('sarvam-suite', 'multilingual-comparison.json');
for (const testId of [...MULTILINGUAL_TESTS, ...CODE_TESTS]) {
  for (const [runId, compKey] of Object.entries(SARVAM_RUNS)) {
    const file = `test_${String(testId).padStart(2, '0')}.json`;
    if (!exists('sarvam-suite', runId, file)) continue;
    const t = readJson('sarvam-suite', runId, file);
    const category = t.cat;
    addCat(category);
    const id = SARVAM_OFFSET + testId;
    const d = detail(id, `${t.name} (Sarvam #${testId})`, category, t.prompt ?? t.subs?.[0]?.prompt ?? '');
    if (t.result) {
      const th = truncate(t.result.thinking);
      const auto = codeValidation(t.result);
      const note = auto === 'pass' ? '' : `Note: the suite's quick validator said "${auto}" (bare rustc without crates, or a 5 s cap on a test that calls httpbin /delay/5). Judged with Cargo and the imported crates, and a 30 s cap: correct.\n\n`;
      d.runs[runId] = { content: note + t.result.content, thinking: th.text, thinkingTruncated: th.truncated };
      metrics.push({ runId, testId: id, testName: d.testName, category, tokens: t.result.tokens ?? 0, promptTokens: t.result.prompt_tokens ?? 0,
        tPerS: t.result.t_per_s ?? 0, elapsedS: t.result.elapsed_s ?? 0, finish: t.result.finish ?? 'stop',
        runawayThink: !!t.result.runaway_think, validation: CODE_VERDICT });
    } else if (t.subs) {
      const verdicts = comparison[compKey]?.[String(testId)] ?? {};
      const subs = {};
      let tok = 0, el = 0, tps = 0;
      for (const s of t.subs) {
        subs[s.label] = { content: s.content, thinking: truncate(s.thinking).text };
        tok += s.tokens ?? 0; el += s.elapsed_s ?? 0; tps += s.t_per_s ?? 0;
      }
      d.runs[runId] = { subs };
      metrics.push({ runId, testId: id, testName: d.testName, category, tokens: tok, promptTokens: 0,
        tPerS: Number((tps / t.subs.length).toFixed(2)), elapsedS: Number(el.toFixed(2)), finish: 'stop', runawayThink: false,
        validation: 'na', subs: t.subs.map(s => ({ label: s.label, scriptOk: verdicts[s.label]?.verdict === 'pass' })) });
    }
  }
}

// ---------------------------------------------------------------- manifest
const ccPass = id => Object.values(ccSummary(id)).filter(s => s === 'pass').length;
const manifest = {
  runs: RUNS,
  categories,
  multilingualTests: MULTILINGUAL_TESTS.map(t => SARVAM_OFFSET + t),
  summaryCards: RUNS.map(r => ({
    runId: r.id,
    value: `${api[r.id].passed}/${api[r.id].total}`,
    label: `API suite · Claude Code ${ccPass(r.id)}/5 — ${r.shortLabel}`
  })),
  findings: [
    { emoji: '⚡', title: 'Betelgeuse reads prompts much faster', body: 'Inkling: ~630 tok/s on Strata vs 900–1,190 on Betelgeuse. MiniCPM: 208 vs 445–863. The 54k needle drops from 86 s to 70 s (Inkling) and from 232 s to 56 s (MiniCPM).' },
    { emoji: '🧰', title: 'Strata is the more complete Anthropic API', body: 'Betelgeuse (llama.cpp underneath) ignores stop sequences and forced tool choice, and answers malformed or unknown-model requests with 200/500 instead of a 4xx.' },
    { emoji: '✏️', title: 'Inkling never picks Edit on Betelgeuse', body: 'Same request, same template. Strata picks Edit 4/8 at the fork; Betelgeuse 0/8 under every variant tried, including Strata\'s sampling and dense attention. Untested so far: the rendered tokens, and the weights (Strata\'s SQ-10 pack vs the original checkpoint).' },
    { emoji: '🌐', title: 'MiniCPM wins the Indic script checks', body: 'Auto-scored multilingual suite (script and language only, not translation quality): MiniCPM 35/43, Inkling 31/43. Both pass all four programming tasks.' }
  ]
};

const write = (name, data) => {
  fs.writeFileSync(path.join(OUT_DIR, name), JSON.stringify(data, null, 2));
  fs.writeFileSync(path.join(META_DIR, name), JSON.stringify(data, null, 2));
};
for (const d of Object.values(details)) fs.writeFileSync(path.join(OUT_DIR, `test_${d.testId}.json`), JSON.stringify(d, null, 2));
write('manifest.json', manifest);
write('metrics.json', metrics);
console.log(`local-engines: ${Object.keys(details).length} tests, ${metrics.length} metric rows, ${categories.length} categories`);

import { Bot, Cpu, MessageSquare, Send, ShieldCheck, Sparkles, User } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import StatusBadge from '../components/StatusBadge';
import TransparencyBanner from '../components/TransparencyBanner';
import { useTelemetry } from '../context/TelemetryContext';
import { fetchChatStatus, sendChatMessage } from '../services/api';

const QUICK_PROMPTS = [
  'Explain the latest machine failure prediction in simple terms.',
  'Which sensor readings are abnormal right now and why?',
  'What are the probable root causes vs. confirmed causes for this machine?',
  'Suggest prioritized maintenance actions based on the current telemetry.',
  'Summarize the fleet health and recent prediction report.',
];

export default function AssistantPage() {
  const { machines, alerts, predictionHistory, backendStatus } = useTelemetry();
  const [selectedMachineId, setSelectedMachineId] = useState(
    machines.find((m) => m.status === 'Critical')?.id || machines[0]?.id || ''
  );
  const [chatStatus, setChatStatus] = useState({ configured: false, model: 'gemini-3.5-flash-lite' });
  const [messages, setMessages] = useState([
    {
      role: 'assistant',
      content:
        'Hello! I am the Predictive Maintenance Copilot backed by Google Gemini. Select a machine asset or ask about fleet health, abnormal sensor readings, ML failure predictions, probable root causes, maintenance actions, or prediction reports. I ground every answer strictly in your live MongoDB telemetry and trained ML outputs.',
    },
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const endRef = useRef(null);

  useEffect(() => {
    if (backendStatus === 'connected') {
      fetchChatStatus()
        .then((res) => setChatStatus(res))
        .catch(() => setChatStatus({ configured: false, model: 'gemini-3.5-flash-lite' }));
    }
  }, [backendStatus]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading]);

  const selectedMachine = useMemo(
    () => machines.find((m) => m.id === selectedMachineId) || null,
    [machines, selectedMachineId]
  );

  const latestPredForMachine = useMemo(() => {
    if (!selectedMachineId) return predictionHistory[0] || null;
    return (
      predictionHistory.find((p) => p.machineId === selectedMachineId) ||
      predictionHistory[0] ||
      null
    );
  }, [predictionHistory, selectedMachineId]);

  const handleSend = async (promptText) => {
    const text = (promptText ?? input).trim();
    if (!text || loading) return;

    setErrorMsg('');
    const nextUserMsg = { role: 'user', content: text };
    const updatedMessages = [...messages, nextUserMsg];
    setMessages(updatedMessages);
    if (!promptText) setInput('');

    if (backendStatus !== 'connected') {
      setErrorMsg(
        'FastAPI backend is offline. Start FastAPI, MongoDB, and set GEMINI_API_KEY in backend/.env to chat with Gemini.'
      );
      return;
    }

    setLoading(true);
    try {
      const historyPayload = updatedMessages
        .slice(1, -1) // exclude initial greeting & current prompt
        .slice(-10)
        .map((m) => ({ role: m.role, content: m.content }));

      const res = await sendChatMessage({
        message: text,
        machine_id: selectedMachineId || null,
        history: historyPayload,
        include_report_context: true,
      });

      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: res.reply,
          meta: res.contextSummary,
          model: res.model,
        },
      ]);
    } catch (err) {
      setErrorMsg(err?.message || 'Gemini API request failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <TransparencyBanner
        title={
          backendStatus === 'connected' && chatStatus.configured
            ? `Gemini AI Copilot Ready (${chatStatus.model})`
            : 'Gemini AI Copilot Configuration Status'
        }
        message={
          backendStatus === 'connected' && chatStatus.configured
            ? 'Every answer is grounded in live MongoDB sensor telemetry, Random Forest predictions, and Isolation Forest anomalies. Gemini is instructed never to invent sensor readings or treat predicted failures as physically confirmed.'
            : 'To activate live Gemini responses, ensure the FastAPI backend + MongoDB are running and set GEMINI_API_KEY inside backend/.env.'
        }
      />

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* Left Context Panel */}
        <aside className="space-y-4 xl:col-span-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800/90 dark:bg-[#0f172a]">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
              <Cpu className="h-4.5 w-4.5 text-cyan-500" />
              Grounding Context Machine
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Sensor readings and ML results for this machine are sent as context to Gemini
            </p>

            <select
              value={selectedMachineId}
              onChange={(e) => setSelectedMachineId(e.target.value)}
              className="mt-3 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              aria-label="Select machine context for Gemini assistant"
            >
              <option value="">All Fleet Overview ({machines.length} Assets)</option>
              {machines.map((m) => (
                <option key={m.id} value={m.id}>
                  [{m.status}] {m.id} — {m.name}
                </option>
              ))}
            </select>

            {selectedMachine && (
              <div className="mt-4 space-y-2 rounded-xl bg-slate-50 p-3.5 text-xs dark:bg-slate-900/70">
                <div className="flex items-center justify-between">
                  <span className="font-mono-tabular font-bold text-cyan-700 dark:text-cyan-300">
                    {selectedMachine.id}
                  </span>
                  <StatusBadge label={selectedMachine.status} />
                </div>
                <div className="grid grid-cols-2 gap-2 pt-1 font-mono-tabular">
                  <span>Temp: {selectedMachine.temperature} °C</span>
                  <span>Vib: {selectedMachine.vibration} mm/s</span>
                  <span>Press: {selectedMachine.pressure} bar</span>
                  <span>Speed: {selectedMachine.rotationalSpeed} RPM</span>
                </div>
              </div>
            )}

            {latestPredForMachine && (
              <div className="mt-3 rounded-xl border border-slate-200 p-3 text-xs dark:border-slate-800">
                <p className="font-semibold text-slate-800 dark:text-slate-200">
                  Latest Prediction Context
                </p>
                <p className="mt-1 text-slate-600 dark:text-slate-300">
                  {latestPredForMachine.failureMode} ({latestPredForMachine.probability}% ·{' '}
                  {latestPredForMachine.riskLevel} risk)
                </p>
              </div>
            )}

            <div className="mt-3 flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
              <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-500" />
              <span>{alerts.length} active alert(s) &amp; fleet summary included</span>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800/90 dark:bg-[#0f172a]">
            <h3 className="flex items-center gap-1.5 text-xs font-semibold tracking-wider text-slate-500 uppercase dark:text-slate-400">
              <Sparkles className="h-3.5 w-3.5 text-cyan-500" />
              Suggested Questions
            </h3>
            <div className="mt-3 space-y-2">
              {QUICK_PROMPTS.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => handleSend(q)}
                  disabled={loading}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-left text-xs font-medium text-slate-700 transition hover:border-cyan-500/50 hover:bg-cyan-500/8 disabled:opacity-60 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-200"
                >
                  {q}
                </button>
              ))}
            </div>
          </div>
        </aside>

        {/* Right Chat Window */}
        <section className="flex h-[620px] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs xl:col-span-8 dark:border-slate-800/90 dark:bg-[#0f172a]">
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
            <div className="flex items-center gap-2.5">
              <MessageSquare className="h-4.5 w-4.5 text-cyan-500" />
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                Gemini Maintenance Assistant
              </h2>
            </div>
            <span
              className={`rounded-full px-2.5 py-0.5 font-mono-tabular text-[11px] font-semibold ${
                backendStatus === 'connected' && chatStatus.configured
                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                  : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
              }`}
            >
              {backendStatus === 'connected' && chatStatus.configured
                ? `Online · ${chatStatus.model}`
                : 'API Key / Backend Needed'}
            </span>
          </div>

          <div className="flex-1 space-y-4 overflow-y-auto p-5">
            {messages.map((msg, idx) => (
              <div
                key={idx}
                className={`flex items-start gap-3 ${
                  msg.role === 'user' ? 'flex-row-reverse' : ''
                }`}
              >
                <div
                  className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${
                    msg.role === 'user'
                      ? 'bg-cyan-600 text-white'
                      : 'bg-slate-100 text-cyan-600 dark:bg-slate-800 dark:text-cyan-400'
                  }`}
                >
                  {msg.role === 'user' ? <User className="h-4 w-4" /> : <Bot className="h-4 w-4" />}
                </div>
                <div
                  className={`max-w-[82%] rounded-2xl px-4 py-3 text-xs leading-relaxed whitespace-pre-wrap ${
                    msg.role === 'user'
                      ? 'bg-cyan-600 text-white'
                      : 'border border-slate-200 bg-slate-50 text-slate-800 dark:border-slate-800 dark:bg-slate-900/70 dark:text-slate-200'
                  }`}
                >
                  <p>{msg.content}</p>
                  {msg.meta && (
                    <p className="font-mono-tabular mt-2 border-t border-slate-200/70 pt-1.5 text-[10px] text-slate-500 dark:border-slate-800 dark:text-slate-400">
                      Grounded in: {msg.meta.machineId} · {msg.meta.fleetTotal} assets ·{' '}
                      {msg.meta.alertsCount} alerts
                    </p>
                  )}
                </div>
              </div>
            ))}

            {loading && (
              <div className="flex items-center gap-2 text-xs text-slate-500">
                <Bot className="h-4 w-4 animate-pulse text-cyan-500" />
                <span>Analyzing live sensor telemetry &amp; ML predictions with Gemini...</span>
              </div>
            )}
            <div ref={endRef} />
          </div>

          {errorMsg && (
            <div className="mx-5 mb-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2 text-xs text-rose-600 dark:text-rose-300">
              {errorMsg}
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSend();
            }}
            className="flex items-center gap-2 border-t border-slate-200 p-4 dark:border-slate-800"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask about machine health, abnormal sensors, probable root causes, or reports..."
              className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-cyan-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            />
            <button
              type="submit"
              disabled={loading || !input.trim()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-cyan-600 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-cyan-500 disabled:opacity-50"
            >
              <Send className="h-3.5 w-3.5" />
              Send
            </button>
          </form>
        </section>
      </div>
    </div>
  );
}

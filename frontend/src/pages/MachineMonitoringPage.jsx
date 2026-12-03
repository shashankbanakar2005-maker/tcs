import { ArrowUpDown, Gauge, Plus, Search, Thermometer, Waves, Wind, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import SensorTrendChart from '../components/SensorTrendChart';
import StatusBadge from '../components/StatusBadge';
import { useTelemetry } from '../context/TelemetryContext';

const STATUS_FILTERS = ['All', 'Healthy', 'Attention', 'Critical'];

export default function MachineMonitoringPage() {
  const { machines, registerMachine } = useTelemetry();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [sortBy, setSortBy] = useState({ key: 'id', dir: 'asc' });
  const [selectedId, setSelectedId] = useState(machines[0]?.id || '');
  const [chartMetric, setChartMetric] = useState('temperature');
  const [showAddForm, setShowAddForm] = useState(false);
  const [formError, setFormError] = useState('');
  const [newMachine, setNewMachine] = useState({
    id: '',
    name: '',
    type: 'Industrial Motor',
    location: 'Line A',
    temperature: '64.5',
    vibration: '2.1',
    pressure: '6.0',
    rotationalSpeed: '1800',
  });

  const handleAddMachine = async (e) => {
    e.preventDefault();
    setFormError('');
    try {
      const res = await registerMachine({
        id: newMachine.id.trim(),
        name: newMachine.name.trim(),
        type: newMachine.type.trim(),
        location: newMachine.location.trim(),
        temperature: Number(newMachine.temperature),
        vibration: Number(newMachine.vibration),
        pressure: Number(newMachine.pressure),
        rotationalSpeed: Number(newMachine.rotationalSpeed),
        operatingHours: 0,
      });
      setSelectedId(res.machine.id);
      setShowAddForm(false);
      setNewMachine({
        id: '',
        name: '',
        type: 'Industrial Motor',
        location: 'Line A',
        temperature: '64.5',
        vibration: '2.1',
        pressure: '6.0',
        rotationalSpeed: '1800',
      });
    } catch (err) {
      setFormError(err?.message || 'Failed to register machine.');
    }
  };

  const filteredMachines = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = machines.filter((m) => {
      const matchesStatus = statusFilter === 'All' || m.status === statusFilter;
      const matchesSearch =
        !q ||
        m.id.toLowerCase().includes(q) ||
        m.name.toLowerCase().includes(q) ||
        m.location.toLowerCase().includes(q);
      return matchesStatus && matchesSearch;
    });

    return [...list].sort((a, b) => {
      const valA = a[sortBy.key];
      const valB = b[sortBy.key];
      if (typeof valA === 'number' && typeof valB === 'number') {
        return sortBy.dir === 'asc' ? valA - valB : valB - valA;
      }
      return sortBy.dir === 'asc'
        ? String(valA).localeCompare(String(valB))
        : String(valB).localeCompare(String(valA));
    });
  }, [machines, search, statusFilter, sortBy]);

  const selectedMachine = useMemo(
    () => machines.find((m) => m.id === selectedId) || filteredMachines[0] || machines[0],
    [machines, filteredMachines, selectedId]
  );

  const toggleSort = (key) => {
    setSortBy((prev) => ({
      key,
      dir: prev.key === key && prev.dir === 'asc' ? 'desc' : 'asc',
    }));
  };

  return (
    <div className="space-y-6">
      {/* Filter & Search Toolbar */}
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:flex-row sm:items-center sm:justify-between dark:border-slate-800/90 dark:bg-[#0f172a]">
        <div className="relative flex-1 sm:max-w-sm">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by Machine ID, name, or zone..."
            className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-cyan-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {STATUS_FILTERS.map((status) => (
            <button
              key={status}
              type="button"
              onClick={() => setStatusFilter(status)}
              className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                statusFilter === status
                  ? 'bg-cyan-500 text-white shadow-xs'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
              }`}
            >
              {status}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setShowAddForm((prev) => !prev)}
            className="ml-1 inline-flex items-center gap-1.5 rounded-xl bg-cyan-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-cyan-500"
          >
            {showAddForm ? <X className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
            {showAddForm ? 'Close' : 'Register Asset'}
          </button>
        </div>
      </div>

      {showAddForm && (
        <form
          onSubmit={handleAddMachine}
          className="rounded-2xl border border-cyan-500/30 bg-white p-5 shadow-xs dark:bg-[#0f172a]"
        >
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
            Register New Machine Asset
          </h2>
          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <input
              required
              placeholder="Machine ID (e.g. PMP-014)"
              value={newMachine.id}
              onChange={(e) => setNewMachine((p) => ({ ...p, id: e.target.value }))}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
            />
            <input
              required
              placeholder="Machine Name"
              value={newMachine.name}
              onChange={(e) => setNewMachine((p) => ({ ...p, name: e.target.value }))}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
            />
            <input
              required
              placeholder="Type"
              value={newMachine.type}
              onChange={(e) => setNewMachine((p) => ({ ...p, type: e.target.value }))}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
            />
            <input
              required
              placeholder="Location"
              value={newMachine.location}
              onChange={(e) => setNewMachine((p) => ({ ...p, location: e.target.value }))}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
            />
            <input
              required
              type="number"
              step="0.1"
              placeholder="Temperature (°C)"
              value={newMachine.temperature}
              onChange={(e) => setNewMachine((p) => ({ ...p, temperature: e.target.value }))}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
            />
            <input
              required
              type="number"
              step="0.01"
              placeholder="Vibration (mm/s)"
              value={newMachine.vibration}
              onChange={(e) => setNewMachine((p) => ({ ...p, vibration: e.target.value }))}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
            />
            <input
              required
              type="number"
              step="0.1"
              placeholder="Pressure (bar)"
              value={newMachine.pressure}
              onChange={(e) => setNewMachine((p) => ({ ...p, pressure: e.target.value }))}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
            />
            <input
              required
              type="number"
              placeholder="Speed (RPM)"
              value={newMachine.rotationalSpeed}
              onChange={(e) => setNewMachine((p) => ({ ...p, rotationalSpeed: e.target.value }))}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
            />
          </div>
          {formError && <p className="mt-2 text-xs text-rose-500">{formError}</p>}
          <div className="mt-3 flex justify-end">
            <button
              type="submit"
              className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-500"
            >
              Save Asset
            </button>
          </div>
        </form>
      )}

      {/* Telemetry Table */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs dark:border-slate-800/90 dark:bg-[#0f172a]">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50/80 text-xs font-semibold tracking-wider text-slate-500 uppercase dark:border-slate-800 dark:bg-slate-900/70 dark:text-slate-400">
              <tr>
                <th className="px-4 py-3.5">
                  <button
                    type="button"
                    onClick={() => toggleSort('id')}
                    className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-white"
                  >
                    Machine ID <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="px-4 py-3.5">Asset &amp; Zone</th>
                <th className="px-4 py-3.5">
                  <button
                    type="button"
                    onClick={() => toggleSort('temperature')}
                    className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-white"
                  >
                    Temperature <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="px-4 py-3.5">
                  <button
                    type="button"
                    onClick={() => toggleSort('vibration')}
                    className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-white"
                  >
                    Vibration <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="px-4 py-3.5">
                  <button
                    type="button"
                    onClick={() => toggleSort('pressure')}
                    className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-white"
                  >
                    Pressure <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="px-4 py-3.5">
                  <button
                    type="button"
                    onClick={() => toggleSort('rotationalSpeed')}
                    className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-white"
                  >
                    Rotational Speed <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="px-4 py-3.5">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
              {filteredMachines.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-sm text-slate-500">
                    No machines match the current search or status filter.
                  </td>
                </tr>
              ) : (
                filteredMachines.map((m) => {
                  const isSelected = selectedMachine?.id === m.id;
                  const tempHigh = m.temperature >= m.thresholds.tempWarn;
                  const vibHigh = m.vibration >= m.thresholds.vibWarn;
                  const pressOut =
                    m.pressure < m.thresholds.pressMin || m.pressure > m.thresholds.pressMax;

                  return (
                    <tr
                      key={m.id}
                      onClick={() => setSelectedId(m.id)}
                      className={`cursor-pointer transition-colors ${
                        isSelected
                          ? 'bg-cyan-500/8 dark:bg-cyan-500/12'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                      }`}
                    >
                      <td className="font-mono-tabular px-4 py-3.5 font-semibold text-cyan-700 dark:text-cyan-300">
                        {m.id}
                      </td>
                      <td className="px-4 py-3.5">
                        <p className="font-medium text-slate-900 dark:text-white">{m.name}</p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {m.type} · {m.location}
                        </p>
                      </td>
                      <td
                        className={`font-mono-tabular px-4 py-3.5 font-medium ${
                          tempHigh
                            ? 'text-amber-600 dark:text-amber-400'
                            : 'text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        {m.temperature.toFixed(1)} °C
                      </td>
                      <td
                        className={`font-mono-tabular px-4 py-3.5 font-medium ${
                          vibHigh
                            ? 'text-rose-600 dark:text-rose-400'
                            : 'text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        {m.vibration.toFixed(2)} mm/s
                      </td>
                      <td
                        className={`font-mono-tabular px-4 py-3.5 font-medium ${
                          pressOut
                            ? 'text-amber-600 dark:text-amber-400'
                            : 'text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        {m.pressure.toFixed(1)} bar
                      </td>
                      <td className="font-mono-tabular px-4 py-3.5 text-slate-700 dark:text-slate-300">
                        {m.rotationalSpeed.toLocaleString()} RPM
                      </td>
                      <td className="px-4 py-3.5">
                        <StatusBadge label={m.status} />
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Selected Machine Detail Panel */}
      {selectedMachine && (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800/90 dark:bg-[#0f172a]">
          <div className="flex flex-col gap-3 border-b border-slate-100 pb-4 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800">
            <div>
              <div className="flex items-center gap-2.5">
                <span className="font-mono-tabular rounded-lg bg-cyan-500/12 px-2.5 py-1 text-xs font-bold text-cyan-700 dark:text-cyan-300">
                  {selectedMachine.id}
                </span>
                <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                  {selectedMachine.name}
                </h2>
                <StatusBadge label={selectedMachine.status} />
              </div>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {selectedMachine.location} · Runtime: {selectedMachine.operatingHours.toLocaleString()} hrs · Updated {selectedMachine.lastUpdated}
              </p>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {[
                { key: 'temperature', label: 'Temp', icon: Thermometer },
                { key: 'vibration', label: 'Vibration', icon: Waves },
                { key: 'pressure', label: 'Pressure', icon: Wind },
                { key: 'rotationalSpeed', label: 'RPM', icon: Gauge },
              ].map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => setChartMetric(item.key)}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                      chartMetric === item.key
                        ? 'bg-cyan-500/15 text-cyan-700 ring-1 ring-cyan-500/30 dark:text-cyan-300'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {item.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-900/70">
              <p className="text-[11px] font-medium text-slate-500">Temp Warn / Crit</p>
              <p className="font-mono-tabular mt-1 text-sm font-semibold text-slate-900 dark:text-white">
                {selectedMachine.thresholds.tempWarn} / {selectedMachine.thresholds.tempCrit} °C
              </p>
            </div>
            <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-900/70">
              <p className="text-[11px] font-medium text-slate-500">Vibration Warn / Crit</p>
              <p className="font-mono-tabular mt-1 text-sm font-semibold text-slate-900 dark:text-white">
                {selectedMachine.thresholds.vibWarn} / {selectedMachine.thresholds.vibCrit} mm/s
              </p>
            </div>
            <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-900/70">
              <p className="text-[11px] font-medium text-slate-500">Pressure Safe Band</p>
              <p className="font-mono-tabular mt-1 text-sm font-semibold text-slate-900 dark:text-white">
                {selectedMachine.thresholds.pressMin} – {selectedMachine.thresholds.pressMax} bar
              </p>
            </div>
            <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-900/70">
              <p className="text-[11px] font-medium text-slate-500">Nominal Speed</p>
              <p className="font-mono-tabular mt-1 text-sm font-semibold text-slate-900 dark:text-white">
                {selectedMachine.thresholds.rpmNominal.toLocaleString()} RPM
              </p>
            </div>
          </div>

          <div className="mt-4">
            <SensorTrendChart machine={selectedMachine} metric={chartMetric} height={240} />
          </div>
        </section>
      )}
    </div>
  );
}

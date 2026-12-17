import { useEffect, useState } from 'react';
import axios from 'axios';
import { io } from 'socket.io-client';
import {
  LineChart, Line, XAxis, YAxis, Tooltip, CartesianGrid,
  ResponsiveContainer, BarChart, Bar,
} from 'recharts';

const API = import.meta.env.VITE_API_URL || 'http://localhost:5000';
const CITIES = ['Delhi', 'Mumbai', 'Bengaluru', 'Kolkata', 'Chennai'];
const STALE_MS = 3 * 60 * 60 * 1000; // readings older than 3 hours are marked stale

function Dashboard() {
  const [latest, setLatest] = useState([]);
  const [city, setCity] = useState('Delhi');
  const [history, setHistory] = useState([]);
  const [live, setLive] = useState(false);
  // Bumped whenever the server announces new data, which re-runs the fetch effects
  const [refreshKey, setRefreshKey] = useState(0);

  // Latest reading for every city + pollutant
  useEffect(() => {
    let cancelled = false;
    axios
      .get(`${API}/api/latest`)
      .then((res) => {
        if (cancelled) return;
        const now = Date.now(); // safe here: runs in a callback, not during render
        setLatest(
          res.data.latest.map((r) => ({
            ...r,
            stale: now - new Date(r.fetched_at).getTime() > STALE_MS,
          }))
        );
      })
      .catch((err) => console.error('Failed to load latest readings', err));
    return () => { cancelled = true; };
  }, [refreshKey]);

  // PM2.5 history for the selected city
  useEffect(() => {
    let cancelled = false;
    axios
      .get(`${API}/api/history/${city}/PM2.5`)
      .then((res) => {
        if (cancelled) return;

        // Many stations report at the same time, so average the readings per fetch
        const byTime = {};
        res.data.history.forEach((h) => {
          const key = h.fetched_at.slice(0, 16); // group by minute
          if (!byTime[key]) byTime[key] = [];
          byTime[key].push(h.avg_value);
        });

        setHistory(
          Object.entries(byTime).map(([key, values]) => ({
            time: new Date(key + 'Z').toLocaleString([], {
              day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
            }),
            value: Math.round(values.reduce((a, b) => a + b, 0) / values.length),
          }))
        );
      })
      .catch((err) => console.error('Failed to load history', err));
    return () => { cancelled = true; };
  }, [city, refreshKey]);

  // Real-time: when the server broadcasts new data, trigger a refetch
  useEffect(() => {
    const socket = io(API);
    socket.on('connect', () => setLive(true));
    socket.on('disconnect', () => setLive(false));
    socket.on('aqi-update', () => setRefreshKey((k) => k + 1));
    return () => socket.disconnect();
  }, []);

  const cityCards = latest.filter((r) => r._id.city === city);

  const comparison = CITIES.map((c) => {
    const row = latest.find((r) => r._id.city === c && r._id.pollutant_id === 'PM2.5');
    return { city: c, pm25: row ? row.latest_value : 0 };
  });

  return (
    <div className="max-w-4xl mx-auto mt-10 p-6 space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-gray-800">Live AQI Dashboard</h1>
        <span className={`text-sm ${live ? 'text-green-600' : 'text-red-500'}`}>
          {live ? '● Live' : '● Disconnected'}
        </span>
      </div>

      <select
        value={city}
        onChange={(e) => setCity(e.target.value)}
        className="border border-gray-300 rounded-lg px-3 py-2"
      >
        {CITIES.map((c) => <option key={c}>{c}</option>)}
      </select>

      {/* Pollutant cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {cityCards.map((r) => (
          <div key={r._id.pollutant_id} className="bg-white rounded-xl shadow p-4">
            <p className="text-sm text-gray-500">{r._id.pollutant_id}</p>
            <p className="text-3xl font-bold text-gray-800">{r.latest_value}</p>
            <p className="text-xs text-gray-400">{r.last_update}</p>
            {r.stale && <p className="text-xs text-orange-500 mt-1">⚠ stale reading</p>}
          </div>
        ))}
      </div>

      {/* PM2.5 trend */}
      <div className="bg-white rounded-xl shadow p-4">
        <h2 className="font-semibold text-gray-700 mb-2">{city} PM2.5 trend</h2>
        <div style={{ width: '100%', height: 250 }}>
          <ResponsiveContainer>
            <LineChart data={history}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="time" tick={{ fontSize: 11 }} />
              <YAxis />
              <Tooltip />
              <Line type="monotone" dataKey="value" stroke="#2563eb" strokeWidth={2} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* City comparison */}
      <div className="bg-white rounded-xl shadow p-4">
        <h2 className="font-semibold text-gray-700 mb-2">PM2.5 across cities</h2>
        <div style={{ width: '100%', height: 250 }}>
          <ResponsiveContainer>
            <BarChart data={comparison}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="city" />
              <YAxis />
              <Tooltip />
              <Bar dataKey="pm25" fill="#16a34a" />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
}

export default Dashboard;
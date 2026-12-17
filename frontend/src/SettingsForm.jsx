import { useState } from 'react';
import axios from 'axios';
const API = import.meta.env.VITE_API_URL || 'http://localhost:5000';

const CITIES = ['Delhi', 'Mumbai', 'Bangaluru', 'Kolkata', 'Chennai'];

function SettingsForm() {
  const [email, setEmail] = useState('');
  const [city, setCity] = useState('Delhi');
  const [threshold, setThreshold] = useState(100);
  const [sensitiveGroup, setSensitiveGroup] = useState(false);
  const [status, setStatus] = useState(null);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setStatus('saving');

    try {
      await axios.post(`${API}/api/users`, {
        email,
        city,
        threshold: Number(threshold),
        sensitive_group: sensitiveGroup,
      });
      setStatus('success');
    } catch (err) {
      console.error(err);
      setStatus('error');
    }
  };

  return (
    <div className="max-w-md mx-auto mt-10 p-6 bg-white rounded-xl shadow-md">
      <h1 className="text-2xl font-bold mb-6 text-gray-800">AQI Alert Settings</h1>

      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Email</label>
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="w-full border border-gray-300 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
            placeholder="you@example.com"
          />
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">City</label>
          <select
            value={city}
            onChange={(e) => setCity(e.target.value)}
            className="w-full border border-gray-300 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            {CITIES.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">
            PM2.5 Alert Threshold: {threshold}
          </label>
          <input
            type="range"
            min="50"
            max="300"
            value={threshold}
            onChange={(e) => setThreshold(e.target.value)}
            className="w-full"
          />
        </div>

        <div className="flex items-center gap-2">
          <input
            type="checkbox"
            id="sensitive"
            checked={sensitiveGroup}
            onChange={(e) => setSensitiveGroup(e.target.checked)}
            className="h-4 w-4"
          />
          <label htmlFor="sensitive" className="text-sm text-gray-700">
            I'm in a sensitive group (asthma, elderly, child, etc.)
          </label>
        </div>

        <button
          type="submit"
          disabled={status === 'saving'}
          className="w-full bg-blue-600 text-white py-2 rounded-lg font-medium hover:bg-blue-700 transition disabled:opacity-50"
        >
          {status === 'saving' ? 'Saving...' : 'Save Preferences'}
        </button>

        {status === 'success' && (
          <p className="text-green-600 text-sm text-center">✅ Preferences saved!</p>
        )}
        {status === 'error' && (
          <p className="text-red-600 text-sm text-center">❌ Something went wrong. Try again.</p>
        )}
      </form>
    </div>
  );
}

export default SettingsForm;
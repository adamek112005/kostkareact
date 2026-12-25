import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import './style.css';
import './home.css';
import './interface.css';
import { Capacitor } from '@capacitor/core';
import { BluetoothLowEnergy } from '@capgo/capacitor-bluetooth-low-energy';
import { installBluetoothLowEnergyShim } from './native/bluetoothShim.js';
import { serializeBluetooth } from './native/serializeBluetooth.js';

if (Capacitor.getPlatform() === 'android') installBluetoothLowEnergyShim(serializeBluetooth(BluetoothLowEnergy));

if (import.meta.env.PROD && Capacitor.getPlatform() === 'web' && 'serviceWorker' in navigator) {
  void navigator.serviceWorker.register(import.meta.env.BASE_URL + 'sw.js').catch(() => {});
}

createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);

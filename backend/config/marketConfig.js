'use strict';

/**
 * Tick size factor: 1 INR = 100 paise ticks.
 * All matching engines and portfolio ledgers operate strictly on integer paise ticks.
 */
const TICKS_PER_RUPEE = 100;

const STOCK_CATALOG = [
  {
    symbol: 'RELIANCE',
    name: 'Reliance Industries Ltd',
    sector: 'Energy & Retail',
    exchange: 'NSE',
    basePriceTicks: 245000, // ₹2,450.00
    prevCloseTicks: 243650,
    lotStepTicks: 50, // ₹0.50 step for seed depth
  },
  {
    symbol: 'TCS',
    name: 'Tata Consultancy Services Ltd',
    sector: 'IT Services',
    exchange: 'NSE',
    basePriceTicks: 352000, // ₹3,520.00
    prevCloseTicks: 349800,
    lotStepTicks: 100,
  },
  {
    symbol: 'INFY',
    name: 'Infosys Ltd',
    sector: 'IT Services',
    exchange: 'NSE',
    basePriceTicks: 151000, // ₹1,510.00
    prevCloseTicks: 151920,
    lotStepTicks: 50,
  },
  {
    symbol: 'HDFCBANK',
    name: 'HDFC Bank Ltd',
    sector: 'Banking',
    exchange: 'NSE',
    basePriceTicks: 168000, // ₹1,680.00
    prevCloseTicks: 167240,
    lotStepTicks: 50,
  },
  {
    symbol: 'ICICIBANK',
    name: 'ICICI Bank Ltd',
    sector: 'Banking',
    exchange: 'NSE',
    basePriceTicks: 112500, // ₹1,125.00
    prevCloseTicks: 113100,
    lotStepTicks: 25,
  },
  {
    symbol: 'WIPRO',
    name: 'Wipro Ltd',
    sector: 'IT Services',
    exchange: 'NSE',
    basePriceTicks: 46500, // ₹465.00
    prevCloseTicks: 46180,
    lotStepTicks: 15,
  },
];

const STOCK_MAP = new Map(STOCK_CATALOG.map((s) => [s.symbol, s]));
const SYMBOLS = STOCK_CATALOG.map((s) => s.symbol);

const DEFAULT_TRADER_ID = 'Agasthya';
const DEFAULT_TRADERS = ['Agasthya', 'Ananya', 'Rohan', 'Vijaya'];
const DEFAULT_STARTING_CASH_TICKS = 250_000_000; // ₹25,00,000.00
const DEFAULT_STARTER_HOLDINGS = {
  RELIANCE: 50,
  TCS: 30,
  INFY: 60,
  HDFCBANK: 50,
  ICICIBANK: 80,
  WIPRO: 150,
};

const MARKET_MAKER_ID = 'MarketMaker';
const MARKET_MAKER_CASH_TICKS = 50_000_000_000; // ₹50 Cr virtual reserve
const MARKET_MAKER_HOLDING_QTY = 100_000;

function ticksToRupees(ticks) {
  if (ticks === null || ticks === undefined) return null;
  return Number((ticks / TICKS_PER_RUPEE).toFixed(2));
}

function rupeesToTicks(rupees) {
  const num = Number(rupees);
  if (!Number.isFinite(num) || num <= 0) {
    throw new Error(`Invalid price value "${rupees}". Expected a positive number.`);
  }
  const scaled = num * TICKS_PER_RUPEE;
  const rounded = Math.round(scaled);
  // Reject sub-paise precision like 100.123 while allowing IEEE float noise like 100.55 * 100.
  if (Math.abs(scaled - rounded) > 1e-6) {
    throw new Error(`Price "${rupees}" supports at most 2 decimal places (1 paisa tick).`);
  }
  if (!Number.isSafeInteger(rounded) || rounded <= 0) {
    throw new Error(`Price "${rupees}" converted to invalid tick value.`);
  }
  return rounded;
}

module.exports = {
  TICKS_PER_RUPEE,
  STOCK_CATALOG,
  STOCK_MAP,
  SYMBOLS,
  DEFAULT_TRADER_ID,
  DEFAULT_TRADERS,
  DEFAULT_STARTING_CASH_TICKS,
  DEFAULT_STARTER_HOLDINGS,
  MARKET_MAKER_ID,
  MARKET_MAKER_CASH_TICKS,
  MARKET_MAKER_HOLDING_QTY,
  ticksToRupees,
  rupeesToTicks,
};

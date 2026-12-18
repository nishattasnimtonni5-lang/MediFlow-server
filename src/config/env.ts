import dotenv from 'dotenv';

dotenv.config();

interface EnvConfig {
  PORT: number;
  NODE_ENV: 'development' | 'production' | 'test';
  BETTER_AUTH_SECRET: string;
  CLIENT_URL: string;
}

const requireEnv = (name: string): string => {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`${name} is not defined`);
  }
  return value;
};

const env: EnvConfig = {
  PORT: Number(process.env.PORT) || 5000,
  NODE_ENV:
    (process.env.NODE_ENV as EnvConfig['NODE_ENV']) || 'development',
  BETTER_AUTH_SECRET: requireEnv('BETTER_AUTH_SECRET'),
  CLIENT_URL: process.env.CLIENT_URL?.trim() || 'http://localhost:3000',
};

export default env;

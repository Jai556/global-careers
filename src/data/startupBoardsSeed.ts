export interface StartupBoardSeed {
  companyName: string;
  website: string;
  atsType: 'greenhouse' | 'lever' | 'ashby';
  boardToken: string;
  boardUrl: string;
  countryHint?: string;
  tier?: number;
}

export const STARTUP_BOARDS_SEED: StartupBoardSeed[] = [
  // Greenhouse — Global & India High-Growth Tech
  { companyName: 'Stripe', website: 'stripe.com', atsType: 'greenhouse', boardToken: 'stripe', boardUrl: 'https://boards.greenhouse.io/stripe', countryHint: 'United States', tier: 1 },
  { companyName: 'Figma', website: 'figma.com', atsType: 'greenhouse', boardToken: 'figma', boardUrl: 'https://boards.greenhouse.io/figma', countryHint: 'United States', tier: 1 },
  { companyName: 'Databricks', website: 'databricks.com', atsType: 'greenhouse', boardToken: 'databricks', boardUrl: 'https://boards.greenhouse.io/databricks', countryHint: 'United States', tier: 1 },
  { companyName: 'Discord', website: 'discord.com', atsType: 'greenhouse', boardToken: 'discord', boardUrl: 'https://boards.greenhouse.io/discord', countryHint: 'United States', tier: 1 },
  { companyName: 'Scale AI', website: 'scale.com', atsType: 'greenhouse', boardToken: 'scaleai', boardUrl: 'https://boards.greenhouse.io/scaleai', countryHint: 'United States', tier: 1 },
  { companyName: 'Airbnb', website: 'airbnb.com', atsType: 'greenhouse', boardToken: 'airbnb', boardUrl: 'https://boards.greenhouse.io/airbnb', countryHint: 'United States', tier: 1 },
  { companyName: 'Coinbase', website: 'coinbase.com', atsType: 'greenhouse', boardToken: 'coinbase', boardUrl: 'https://boards.greenhouse.io/coinbase', countryHint: 'United States', tier: 1 },
  { companyName: 'Cloudflare', website: 'cloudflare.com', atsType: 'greenhouse', boardToken: 'cloudflare', boardUrl: 'https://boards.greenhouse.io/cloudflare', countryHint: 'United States', tier: 1 },
  { companyName: 'MongoDB', website: 'mongodb.com', atsType: 'greenhouse', boardToken: 'mongodb', boardUrl: 'https://boards.greenhouse.io/mongodb', countryHint: 'United States', tier: 1 },
  { companyName: 'Airtable', website: 'airtable.com', atsType: 'greenhouse', boardToken: 'airtable', boardUrl: 'https://boards.greenhouse.io/airtable', countryHint: 'United States', tier: 1 },
  { companyName: 'Brex', website: 'brex.com', atsType: 'greenhouse', boardToken: 'brex', boardUrl: 'https://boards.greenhouse.io/brex', countryHint: 'United States', tier: 1 },
  { companyName: 'Asana', website: 'asana.com', atsType: 'greenhouse', boardToken: 'asana', boardUrl: 'https://boards.greenhouse.io/asana', countryHint: 'United States', tier: 1 },
  { companyName: 'Intercom', website: 'intercom.com', atsType: 'greenhouse', boardToken: 'intercom', boardUrl: 'https://boards.greenhouse.io/intercom', countryHint: 'Ireland', tier: 1 },
  { companyName: 'Duolingo', website: 'duolingo.com', atsType: 'greenhouse', boardToken: 'duolingo', boardUrl: 'https://boards.greenhouse.io/duolingo', countryHint: 'United States', tier: 1 },
  { companyName: 'Pinterest', website: 'pinterest.com', atsType: 'greenhouse', boardToken: 'pinterest', boardUrl: 'https://boards.greenhouse.io/pinterest', countryHint: 'United States', tier: 1 },
  { companyName: 'Reddit', website: 'reddit.com', atsType: 'greenhouse', boardToken: 'reddit', boardUrl: 'https://boards.greenhouse.io/reddit', countryHint: 'United States', tier: 1 },
  { companyName: 'Lyft', website: 'lyft.com', atsType: 'greenhouse', boardToken: 'lyft', boardUrl: 'https://boards.greenhouse.io/lyft', countryHint: 'United States', tier: 2 },
  { companyName: 'Twilio', website: 'twilio.com', atsType: 'greenhouse', boardToken: 'twilio', boardUrl: 'https://boards.greenhouse.io/twilio', countryHint: 'United States', tier: 2 },
  { companyName: 'Dropbox', website: 'dropbox.com', atsType: 'greenhouse', boardToken: 'dropbox', boardUrl: 'https://boards.greenhouse.io/dropbox', countryHint: 'United States', tier: 2 },
  { companyName: 'Robinhood', website: 'robinhood.com', atsType: 'greenhouse', boardToken: 'robinhood', boardUrl: 'https://boards.greenhouse.io/robinhood', countryHint: 'United States', tier: 2 },
  { companyName: 'Postman', website: 'postman.com', atsType: 'greenhouse', boardToken: 'postman', boardUrl: 'https://boards.greenhouse.io/postman', countryHint: 'India', tier: 1 },
  { companyName: 'BrowserStack', website: 'browserstack.com', atsType: 'greenhouse', boardToken: 'browserstack', boardUrl: 'https://boards.greenhouse.io/browserstack', countryHint: 'India', tier: 1 },
  { companyName: 'Razorpay', website: 'razorpay.com', atsType: 'greenhouse', boardToken: 'razorpay', boardUrl: 'https://boards.greenhouse.io/razorpay', countryHint: 'India', tier: 1 },
  { companyName: 'Vercel', website: 'vercel.com', atsType: 'greenhouse', boardToken: 'vercel', boardUrl: 'https://boards.greenhouse.io/vercel', countryHint: 'United States', tier: 1 },
  { companyName: 'Anthropic', website: 'anthropic.com', atsType: 'greenhouse', boardToken: 'anthropic', boardUrl: 'https://boards.greenhouse.io/anthropic', countryHint: 'United States', tier: 1 },
  { companyName: 'xAI', website: 'x.ai', atsType: 'greenhouse', boardToken: 'xai', boardUrl: 'https://boards.greenhouse.io/xai', countryHint: 'United States', tier: 1 },
  { companyName: 'Celonis', website: 'celonis.com', atsType: 'greenhouse', boardToken: 'celonis', boardUrl: 'https://boards.greenhouse.io/celonis', countryHint: 'Germany', tier: 1 },
  { companyName: 'Adyen', website: 'adyen.com', atsType: 'greenhouse', boardToken: 'adyen', boardUrl: 'https://boards.greenhouse.io/adyen', countryHint: 'Netherlands', tier: 1 },
  { companyName: 'Monzo', website: 'monzo.com', atsType: 'greenhouse', boardToken: 'monzo', boardUrl: 'https://boards.greenhouse.io/monzo', countryHint: 'United Kingdom', tier: 1 },
  { companyName: 'Deliveroo', website: 'deliveroo.co.uk', atsType: 'greenhouse', boardToken: 'deliveroo', boardUrl: 'https://boards.greenhouse.io/deliveroo', countryHint: 'United Kingdom', tier: 2 },

  // Lever — India & Global Startups
  { companyName: 'Meesho', website: 'meesho.com', atsType: 'lever', boardToken: 'meesho', boardUrl: 'https://jobs.lever.co/meesho', countryHint: 'India', tier: 1 },
  { companyName: 'Anyscale', website: 'anyscale.com', atsType: 'lever', boardToken: 'anyscale', boardUrl: 'https://jobs.lever.co/anyscale', countryHint: 'United States', tier: 1 },
  { companyName: 'Anchorage Digital', website: 'anchorage.com', atsType: 'lever', boardToken: 'anchorage', boardUrl: 'https://jobs.lever.co/anchorage', countryHint: 'United States', tier: 1 },
  { companyName: 'CRED', website: 'cred.club', atsType: 'lever', boardToken: 'cred', boardUrl: 'https://jobs.lever.co/cred', countryHint: 'India', tier: 1 },
  { companyName: 'Groww', website: 'groww.in', atsType: 'lever', boardToken: 'groww', boardUrl: 'https://jobs.lever.co/groww', countryHint: 'India', tier: 1 },
  { companyName: 'Mistral AI', website: 'mistral.ai', atsType: 'lever', boardToken: 'mistral', boardUrl: 'https://jobs.lever.co/mistral', countryHint: 'France', tier: 1 },
  { companyName: 'Palantir', website: 'palantir.com', atsType: 'lever', boardToken: 'palantir', boardUrl: 'https://jobs.lever.co/palantir', countryHint: 'United States', tier: 2 },
  { companyName: 'Spotify', website: 'spotify.com', atsType: 'lever', boardToken: 'spotify', boardUrl: 'https://jobs.lever.co/spotify', countryHint: 'Sweden', tier: 2 },

  // Ashby — Fast-Moving AI & Developer Startups
  { companyName: 'Linear', website: 'linear.app', atsType: 'ashby', boardToken: 'linear', boardUrl: 'https://jobs.ashbyhq.com/linear', countryHint: 'United States', tier: 1 },
  { companyName: 'Perplexity', website: 'perplexity.ai', atsType: 'ashby', boardToken: 'perplexity', boardUrl: 'https://jobs.ashbyhq.com/perplexity', countryHint: 'United States', tier: 1 },
  { companyName: 'Ramp', website: 'ramp.com', atsType: 'ashby', boardToken: 'ramp', boardUrl: 'https://jobs.ashbyhq.com/ramp', countryHint: 'United States', tier: 1 },
  { companyName: 'Supabase', website: 'supabase.com', atsType: 'ashby', boardToken: 'supabase', boardUrl: 'https://jobs.ashbyhq.com/supabase', countryHint: 'Singapore', tier: 1 },
  { companyName: 'Replit', website: 'replit.com', atsType: 'ashby', boardToken: 'replit', boardUrl: 'https://jobs.ashbyhq.com/replit', countryHint: 'United States', tier: 1 },
  { companyName: 'ElevenLabs', website: 'elevenlabs.io', atsType: 'ashby', boardToken: 'elevenlabs', boardUrl: 'https://jobs.ashbyhq.com/elevenlabs', countryHint: 'United Kingdom', tier: 1 },
  { companyName: 'Deel', website: 'deel.com', atsType: 'ashby', boardToken: 'deel', boardUrl: 'https://jobs.ashbyhq.com/deel', countryHint: 'Worldwide', tier: 1 },
  { companyName: 'PostHog', website: 'posthog.com', atsType: 'ashby', boardToken: 'posthog', boardUrl: 'https://jobs.ashbyhq.com/posthog', countryHint: 'United Kingdom', tier: 1 },
  { companyName: 'Vanta', website: 'vanta.com', atsType: 'ashby', boardToken: 'vanta', boardUrl: 'https://jobs.ashbyhq.com/vanta', countryHint: 'United States', tier: 1 },
  { companyName: 'Modal', website: 'modal.com', atsType: 'ashby', boardToken: 'modal', boardUrl: 'https://jobs.ashbyhq.com/modal', countryHint: 'United States', tier: 1 },
  { companyName: 'Notion', website: 'notion.so', atsType: 'ashby', boardToken: 'notion', boardUrl: 'https://jobs.ashbyhq.com/notion', countryHint: 'United States', tier: 1 },
  { companyName: 'OpenAI', website: 'openai.com', atsType: 'ashby', boardToken: 'openai', boardUrl: 'https://jobs.ashbyhq.com/openai', countryHint: 'United States', tier: 1 }
];

import crypto from "node:crypto";

// X / Twitter — API v2, firmado OAuth 1.0a (user context).
interface TwitterCredentials {
  apiKey: string;
  apiSecret: string;
  accessToken: string;
  accessSecret: string;
}

export function twitterCredentials(): TwitterCredentials | null {
  const c = {
    apiKey: process.env.TWITTER_API_KEY ?? "",
    apiSecret: process.env.TWITTER_API_SECRET ?? "",
    accessToken: process.env.TWITTER_ACCESS_TOKEN ?? "",
    accessSecret: process.env.TWITTER_ACCESS_SECRET ?? "",
  };
  return c.apiKey && c.apiSecret && c.accessToken && c.accessSecret ? c : null;
}

function pe(value: string): string {
  return encodeURIComponent(value).replace(/[!*'()]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
}

function oauthHeader(method: string, url: string, creds: TwitterCredentials): string {
  const params: Record<string, string> = {
    oauth_consumer_key: creds.apiKey,
    oauth_nonce: crypto.randomBytes(16).toString("hex"),
    oauth_signature_method: "HMAC-SHA1",
    oauth_timestamp: Math.floor(Date.now() / 1000).toString(),
    oauth_token: creds.accessToken,
    oauth_version: "1.0",
  };
  const paramString = Object.keys(params)
    .sort()
    .map((k) => `${pe(k)}=${pe(params[k])}`)
    .join("&");
  const base = `${method.toUpperCase()}&${pe(url)}&${pe(paramString)}`;
  const key = `${pe(creds.apiSecret)}&${pe(creds.accessSecret)}`;
  const signature = crypto.createHmac("sha1", key).update(base).digest("base64");
  const all = { ...params, oauth_signature: signature };
  return (
    "OAuth " +
    Object.keys(all)
      .sort()
      .map((k) => `${pe(k)}="${pe(all[k as keyof typeof all])}"`)
      .join(", ")
  );
}

export async function postTweet(text: string, creds: TwitterCredentials): Promise<{ id: string; url: string }> {
  const url = "https://api.twitter.com/2/tweets";
  const res = await fetch(url, {
    method: "POST",
    headers: { Authorization: oauthHeader("POST", url, creds), "Content-Type": "application/json" },
    body: JSON.stringify({ text }),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`X/Twitter ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const json = await res.json();
  return { id: json.data.id, url: `https://x.com/i/web/status/${json.data.id}` };
}

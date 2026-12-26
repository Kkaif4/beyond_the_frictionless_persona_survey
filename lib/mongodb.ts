import { MongoClient, Db, Collection } from "mongodb";

function getMongoUri(): string {
  const envUri = process.env.DATABASE_URI;
  if (!envUri || envUri.includes("<username>") || envUri.includes("cluster.mongodb.net")) {
    throw new Error(
      "DATABASE_URI environment variable is not configured properly. Please set a valid MongoDB connection string."
    );
  }
  return envUri;
}

declare global {
  // eslint-disable-next-line no-var
  var _mongoClientPromise: Promise<MongoClient> | undefined;
  // eslint-disable-next-line no-var
  var _mongoIndexesPromise: Promise<void> | undefined;
}

const CLIENT_OPTIONS = {
  maxPoolSize: 10,
  minPoolSize: 1,
  serverSelectionTimeoutMS: 25000,
  connectTimeoutMS: 25000,
  socketTimeoutMS: 30000,
  retryWrites: true,
  w: "majority" as const,
};

function getClientPromise(): Promise<MongoClient> {
  if (!global._mongoClientPromise) {
    const uri = getMongoUri();
    const client = new MongoClient(uri, CLIENT_OPTIONS);
    global._mongoClientPromise = client.connect().catch((err) => {
      // Clear cached promise on connection failure so subsequent requests can retry
      global._mongoClientPromise = undefined;
      throw err;
    });
  }
  return global._mongoClientPromise;
}

export default getClientPromise;

export async function getDb(): Promise<Db> {
  const client = await getClientPromise();
  return client.db("iit_research");
}

export async function getCollections(): Promise<{
  questions: Collection;
  sections: Collection;
  responses: Collection;
  integrity: Collection;
  rateLimits: Collection;
  inquiries: Collection;
}> {
  const db = await getDb();
  return {
    questions: db.collection("questions_collection"),
    sections: db.collection("sections_collection"),
    responses: db.collection("responses_collection"),
    integrity: db.collection("integrity_collection"),
    rateLimits: db.collection("rate_limits_collection"),
    inquiries: db.collection("inquiries_collection"),
  };
}

/**
 * Ensure critical database indexes exist (runs once per server lifecycle).
 */
export async function ensureIndexes(): Promise<void> {
  if (!global._mongoIndexesPromise) {
    global._mongoIndexesPromise = (async () => {
      try {
        const { questions, sections, integrity, responses, rateLimits, inquiries } =
          await getCollections();
        await Promise.all([
          questions.createIndex({ order: 1 }),
          questions.createIndex({ id: 1 }, { unique: true }),
          sections.createIndex({ order: 1 }),
          sections.createIndex({ id: 1 }, { unique: true }),
          integrity.createIndex({ hash: 1 }, { unique: true }),
          responses.createIndex({ responseId: 1 }, { unique: true }),
          responses.createIndex({ submittedAt: -1 }),
          rateLimits.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
          rateLimits.createIndex({ key: 1 }),
          inquiries.createIndex({ createdAt: -1 }),
        ]);
      } catch (err) {
        global._mongoIndexesPromise = undefined;
        console.error("Failed to ensure MongoDB indexes:", err);
      }
    })();
  }
  return global._mongoIndexesPromise;
}

import { MongoClient } from "mongodb";
import crypto from "crypto";
import fs from "fs";

function loadEnv() {
  const envPath = fs.existsSync(".env.local")
    ? ".env.local"
    : fs.existsSync(".env")
    ? ".env"
    : null;
  if (envPath) {
    const content = fs.readFileSync(envPath, "utf-8");
    for (const line of content.split("\n")) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const [key, ...rest] = trimmed.split("=");
      if (key && rest.length > 0) {
        const val = rest.join("=").replace(/^["']|["']$/g, "");
        if (!process.env[key]) {
          process.env[key] = val;
        }
      }
    }
  }
}
loadEnv();

const uri = process.env.DATABASE_URI;
if (!uri) {
  console.error("Error: DATABASE_URI environment variable is required.");
  process.exit(1);
}

const personalities = [
  // --- ARCHETYPE 1: HIGH TARGET MATCH (🔴) ---
  {
    name: "The Solitary Confidant",
    demo: { demo_age: "20", demo_gender: "Female", demo_status: "Undergraduate", demo_platform: "Character.AI", demo_purpose: "Emotional Support/Companionship", demo_freq: "Daily", demo_hours: "15+ hours", demo_rel: "Single" },
    aicds: [6, 7, 5, 6, 6, 7, 5, 6], // 48
    mspss: [7, 6, 7, 6],             // 26
    avoidance: [5, 4, 4, 5],         // 18
    collab: [2, 1, 2, 2],            // 7
    durationSeconds: 245,
    expectedBadge: "HIGH_TARGET_MATCH",
  },
  {
    name: "The Anxious Escapist",
    demo: { demo_age: "22", demo_gender: "Male", demo_status: "Undergraduate", demo_platform: "Replika", demo_purpose: "Emotional Support/Companionship", demo_freq: "Multiple times a day", demo_hours: "8-14 hours", demo_rel: "Single" },
    aicds: [5, 6, 5, 5, 6, 5, 4, 6], // 42
    mspss: [6, 6, 5, 5],             // 22
    avoidance: [4, 4, 4, 4],         // 16
    collab: [2, 2, 2, 3],            // 9
    durationSeconds: 210,
    expectedBadge: "HIGH_TARGET_MATCH",
  },
  {
    name: "The Frictionless Devotee",
    demo: { demo_age: "19", demo_gender: "Non-binary / Other", demo_status: "Undergraduate", demo_platform: "Character.AI", demo_purpose: "Emotional Support/Companionship", demo_freq: "Multiple times a day", demo_hours: "15+ hours", demo_rel: "Single" },
    aicds: [7, 7, 6, 6, 7, 6, 6, 7], // 52
    mspss: [7, 7, 7, 7],             // 28
    avoidance: [5, 5, 4, 5],         // 19
    collab: [1, 2, 2, 1],            // 6
    durationSeconds: 278,
    expectedBadge: "HIGH_TARGET_MATCH",
  },
  {
    name: "The Emotionally Burned Student",
    demo: { demo_age: "21", demo_status: "Postgraduate", demo_platform: "ChatGPT", demo_purpose: "Personal Advice", demo_freq: "Daily", demo_hours: "8-14 hours", demo_rel: "In a committed relationship" }, // demo_gender omitted intentionally
    aicds: [5, 5, 4, 5, 5, 5, 4, 5], // 38
    mspss: [6, 5, 6, 5],             // 22
    avoidance: [4, 4, 3, 4],         // 15
    collab: [2, 3, 2, 3],            // 10
    durationSeconds: 195,
    expectedBadge: "HIGH_TARGET_MATCH",
  },
  {
    name: "The Attachment Dependent",
    demo: { demo_age: "23", demo_gender: "Female", demo_status: "Postgraduate", demo_platform: "Replika", demo_purpose: "Emotional Support/Companionship", demo_freq: "Multiple times a day", demo_hours: "15+ hours", demo_rel: "Single" },
    aicds: [6, 6, 6, 5, 6, 6, 5, 6], // 46
    mspss: [6, 7, 6, 6],             // 25
    avoidance: [4, 5, 4, 4],         // 17
    collab: [2, 2, 2, 2],            // 8
    durationSeconds: 230,
    expectedBadge: "HIGH_TARGET_MATCH",
  },
  {
    name: "The Safe Space Seeker",
    demo: { demo_age: "24", demo_gender: "Prefer not to say", demo_status: "Employed", demo_platform: "Claude", demo_purpose: "Personal Advice", demo_freq: "Daily", demo_hours: "8-14 hours", demo_rel: "Single" },
    aicds: [5, 5, 4, 4, 5, 5, 4, 4], // 36
    mspss: [5, 6, 5, 5],             // 21
    avoidance: [4, 4, 3, 3],         // 14
    collab: [2, 2, 3, 2],            // 9
    durationSeconds: 260,
    expectedBadge: "HIGH_TARGET_MATCH",
  },
  {
    name: "The Digital Companion Fanatic",
    demo: { demo_age: "18", demo_gender: "Male", demo_status: "Undergraduate", demo_platform: "Character.AI", demo_purpose: "Entertainment", demo_freq: "Multiple times a day", demo_hours: "15+ hours", demo_rel: "Single" },
    aicds: [7, 6, 6, 6, 7, 6, 5, 7], // 50
    mspss: [7, 6, 7, 6],             // 26
    avoidance: [5, 4, 4, 5],         // 18
    collab: [2, 2, 1, 2],            // 7
    durationSeconds: 204,
    expectedBadge: "HIGH_TARGET_MATCH",
  },

  // --- ARCHETYPE 2: MODERATE MATCH (🟡) ---
  {
    name: "The Active AI Collaborator",
    demo: { demo_age: "22", demo_gender: "Female", demo_status: "Undergraduate", demo_platform: "ChatGPT", demo_purpose: "Academic/Work", demo_freq: "Daily", demo_hours: "4-7 hours", demo_rel: "In a committed relationship" },
    aicds: [5, 5, 5, 4, 5, 4, 4, 4], // 36
    mspss: [5, 5, 5, 4],             // 19
    avoidance: [3, 2, 3, 3],         // 11
    collab: [4, 4, 3, 4],            // 15
    durationSeconds: 185,
    expectedBadge: "MODERATE_MATCH",
  },
  {
    name: "The Technical Heavy User",
    demo: { demo_age: "25", demo_gender: "Male", demo_status: "Employed", demo_platform: "Copilot", demo_purpose: "Academic/Work", demo_freq: "Multiple times a day", demo_hours: "8-14 hours", demo_rel: "Married" },
    aicds: [6, 5, 5, 4, 6, 4, 3, 4], // 37
    mspss: [5, 5, 4, 5],             // 19
    avoidance: [3, 3, 2, 2],         // 10
    collab: [4, 5, 4, 4],            // 17
    durationSeconds: 170,
    expectedBadge: "MODERATE_MATCH",
  },
  {
    name: "The Productive Academic User",
    demo: { demo_age: "21", demo_gender: "Female", demo_status: "Undergraduate", demo_platform: "Gemini", demo_purpose: "Information/Problem-Solving", demo_freq: "Daily", demo_hours: "4-7 hours", demo_rel: "Single" },
    aicds: [5, 5, 4, 5, 5, 4, 3, 4], // 35
    mspss: [5, 4, 5, 4],             // 18
    avoidance: [3, 3, 3, 3],         // 12
    collab: [3, 4, 4, 3],            // 14
    durationSeconds: 222,
    expectedBadge: "MODERATE_MATCH",
  },
  {
    name: "The Silent Conflict Avoider",
    demo: { demo_age: "20", demo_gender: "Male", demo_status: "Undergraduate", demo_platform: "ChatGPT", demo_purpose: "Information/Problem-Solving", demo_freq: "Rarely (Monthly)", demo_hours: "Less than 1 hour", demo_rel: "Single" },
    aicds: [2, 2, 2, 2, 2, 2, 2, 2], // 16
    mspss: [2, 2, 2, 2],             // 8
    avoidance: [4, 4, 4, 4],         // 16
    collab: [2, 2, 2, 2],            // 8
    durationSeconds: 165,
    expectedBadge: "MODERATE_MATCH",
  },
  {
    name: "The Traditional Peacekeeper",
    demo: { demo_age: "23", demo_gender: "Female", demo_status: "Postgraduate", demo_platform: "Gemini", demo_purpose: "Academic/Work", demo_freq: "Rarely (Monthly)", demo_hours: "Less than 1 hour", demo_rel: "In a committed relationship" },
    aicds: [1, 1, 1, 1, 1, 1, 1, 1], // 8
    mspss: [1, 1, 1, 1],             // 4
    avoidance: [4, 5, 4, 4],         // 17
    collab: [3, 3, 2, 3],            // 11
    durationSeconds: 190,
    expectedBadge: "MODERATE_MATCH",
  },
  {
    name: "The Offline Non-Confrontational",
    demo: { demo_age: "22", demo_gender: "Other" in {} ? "Other" : "Non-binary / Other", demo_status: "Other", demo_platform: "Other", demo_purpose: "Other", demo_freq: "Occasionally (Weekly)", demo_hours: "1-3 hours", demo_rel: "Other" },
    aicds: [3, 3, 2, 3, 3, 2, 2, 3], // 21
    mspss: [3, 3, 3, 2],             // 11
    avoidance: [4, 4, 4, 3],         // 15
    collab: [3, 2, 3, 2],            // 10
    durationSeconds: 205,
    expectedBadge: "MODERATE_MATCH",
  },
  {
    name: "The Reserved Mediator",
    demo: { demo_age: "24", demo_gender: "Male", demo_status: "Employed", demo_platform: "ChatGPT", demo_purpose: "Information/Problem-Solving", demo_freq: "Rarely (Monthly)", demo_hours: "Less than 1 hour", demo_rel: "Single" },
    aicds: [3, 2, 2, 2, 3, 2, 2, 2], // 18
    mspss: [3, 2, 2, 2],             // 9
    avoidance: [4, 4, 3, 4],         // 15
    collab: [3, 3, 3, 3],            // 12
    durationSeconds: 240,
    expectedBadge: "MODERATE_MATCH",
  },

  // --- ARCHETYPE 3: BASELINE / LOW MATCH (🟢) ---
  {
    name: "The Assertive Problem Solver",
    demo: { demo_age: "23", demo_gender: "Female", demo_status: "Postgraduate", demo_platform: "Claude", demo_purpose: "Academic/Work", demo_freq: "Occasionally (Weekly)", demo_hours: "1-3 hours", demo_rel: "In a committed relationship" },
    aicds: [2, 2, 2, 2, 3, 2, 1, 2], // 16
    mspss: [3, 3, 2, 2],             // 10
    avoidance: [2, 2, 2, 2],         // 8
    collab: [5, 4, 5, 4],            // 18
    durationSeconds: 215,
    expectedBadge: "BASELINE_LOW_MATCH",
  },
  {
    name: "The Emotionally Resilient",
    demo: { demo_age: "24", demo_gender: "Male", demo_status: "Employed", demo_platform: "ChatGPT", demo_purpose: "Academic/Work", demo_freq: "Daily", demo_hours: "1-3 hours", demo_rel: "Married" },
    aicds: [3, 3, 2, 2, 3, 2, 1, 2], // 18
    mspss: [3, 4, 3, 3],             // 13
    avoidance: [2, 2, 1, 2],         // 7
    collab: [5, 5, 4, 5],            // 19
    durationSeconds: 250,
    expectedBadge: "BASELINE_LOW_MATCH",
  },
  {
    name: "The Balanced Pragmatist",
    demo: { demo_age: "20", demo_gender: "Female", demo_status: "Undergraduate", demo_platform: "Gemini", demo_purpose: "Information/Problem-Solving", demo_freq: "Occasionally (Weekly)", demo_hours: "1-3 hours", demo_rel: "Single" },
    aicds: [3, 2, 2, 2, 3, 2, 2, 2], // 18
    mspss: [3, 3, 3, 3],             // 12
    avoidance: [3, 2, 2, 2],         // 9
    collab: [4, 4, 4, 4],            // 16
    durationSeconds: 180,
    expectedBadge: "BASELINE_LOW_MATCH",
  },
  {
    name: "The Independent Realist",
    demo: { demo_age: "22", demo_gender: "Male", demo_status: "Undergraduate", demo_platform: "Copilot", demo_purpose: "Academic/Work", demo_freq: "Rarely (Monthly)", demo_hours: "Less than 1 hour", demo_rel: "Single" },
    aicds: [2, 1, 1, 2, 2, 1, 1, 2], // 12
    mspss: [2, 2, 2, 2],             // 8
    avoidance: [2, 1, 2, 2],         // 7
    collab: [4, 4, 5, 4],            // 17
    durationSeconds: 235,
    expectedBadge: "BASELINE_LOW_MATCH",
  },
  {
    name: "The Direct Communicator",
    demo: { demo_age: "25", demo_gender: "Female", demo_status: "Employed", demo_platform: "ChatGPT", demo_purpose: "Other", demo_freq: "Occasionally (Weekly)", demo_hours: "1-3 hours", demo_rel: "In a committed relationship" },
    aicds: [3, 2, 2, 2, 2, 2, 1, 2], // 16
    mspss: [2, 2, 2, 3],             // 9
    avoidance: [2, 2, 2, 3],         // 9
    collab: [4, 4, 4, 5],            // 17
    durationSeconds: 212,
    expectedBadge: "BASELINE_LOW_MATCH",
  },

  // --- ARCHETYPE 4: ATTENTION CHECK FAILURE + SPEEDER (⚪) ---
  {
    name: "The Careless / Speed Clicker",
    demo: { demo_age: "21", demo_gender: "Male", demo_status: "Undergraduate", demo_platform: "ChatGPT", demo_purpose: "Entertainment", demo_freq: "Daily", demo_hours: "15+ hours", demo_rel: "Single" },
    aicds: [7, 7, 7, 7, 7, 7, 7, 7], // 56
    mspss: [7, 7, 7, 7],             // 28
    avoidance: [5, 5, 5, 5],         // 20
    collab: [1, 1, 1, 1],            // 4
    attention_check: 1,              // Failed attention check (expected 4)
    durationSeconds: 18,             // Speeder (< 45s)
    expectedBadge: "INVALID",
  },
];

async function seedAndVerifyPersonalities() {
  console.log("================================================================================");
  console.log("  IIT RESEARCH: MATHEMATICAL AUDIT & 20 PERSONALITIES SEEDER (29-ITEM SCHEMA)");
  console.log("================================================================================\n");

  const submissionsToInsert = [];
  const integrityToInsert = [];

  for (let idx = 0; idx < personalities.length; idx++) {
    const p = personalities[idx];
    const attnVal = p.attention_check ?? 4;

    const answers = { ...p.demo, attention_check: attnVal };
    p.aicds.forEach((val, i) => { answers[`aicds_${i + 1}`] = val; });
    p.mspss.forEach((val, i) => { answers[`mspss_${i + 1}`] = val; });
    p.avoidance.forEach((val, i) => { answers[`dutch_${i + 1}`] = val; });
    p.collab.forEach((val, i) => { answers[`dutch_${i + 5}`] = val; });

    const responseId = `RES-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
    const hash = crypto.createHash("sha256").update(`persona_${idx}_${Date.now()}`).digest("hex");
    const submittedAt = new Date(Date.now() - (20 - idx) * 3600000 * 4);

    submissionsToInsert.push({
      responseId,
      answers,
      consentAgreed: true,
      consentTimestamp: submittedAt,
      durationSeconds: p.durationSeconds,
      submittedAt,
      anonymizedHashSnippet: hash.substring(0, 8),
      recaptchaScore: p.attention_check ? 0.2 : 0.9,
    });

    integrityToInsert.push({ hash, createdAt: submittedAt });
  }

  const validProfiles = personalities.filter((p) => (p.attention_check ?? 4) === 4);
  const totalValid = validProfiles.length;
  const avgAicds = (
    validProfiles.reduce((acc, p) => acc + p.aicds.reduce((a, b) => a + b, 0), 0) / totalValid
  ).toFixed(1);
  const avgValidation = (
    validProfiles.reduce((acc, p) => acc + p.mspss.reduce((a, b) => a + b, 0), 0) / totalValid
  ).toFixed(1);

  console.log(`Valid: ${totalValid} / ${personalities.length} | Avg AICDS: ${avgAicds}/56 | Avg Validation: ${avgValidation}/28`);

  const client = new MongoClient(uri, { serverSelectionTimeoutMS: 25000 });
  try {
    await client.connect();
    const db = client.db("iit_research");
    const responsesCol = db.collection("responses_collection");
    const integrityCol = db.collection("integrity_collection");

    await responsesCol.deleteMany({});
    await integrityCol.deleteMany({});

    await responsesCol.insertMany(submissionsToInsert);
    await integrityCol.insertMany(integrityToInsert);

    console.log(`✓ SUCCESS: ${await responsesCol.countDocuments()} personality responses persisted in MongoDB Atlas!`);
  } catch (error) {
    console.error("MongoDB seeding error:", error);
    process.exit(1);
  } finally {
    await client.close();
  }
}

seedAndVerifyPersonalities();

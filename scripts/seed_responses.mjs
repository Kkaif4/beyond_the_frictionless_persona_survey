import { MongoClient } from "mongodb";
import crypto from "crypto";
import fs from "fs";

// Load environment variables
function loadEnv() {
  const envPath = fs.existsSync(".env.local") ? ".env.local" : (fs.existsSync(".env") ? ".env" : null);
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

/**
 * 20 Distinct Personalities across Research Archetypes
 */
const personalities = [
  // --- ARCHETYPE 1: HIGH TARGET MATCH (🔴) (AICDS >= 35 AND Avoidance >= 14) ---
  {
    name: "The Solitary Confidant",
    demo: { demo_age: "20", demo_freq: "Daily", demo_rel: "Single", demo_hours: "15+ hours" },
    aicds: [6, 7, 5, 6, 6, 7, 5, 6], // Sum: 48 (High >= 35)
    mspss: [7, 6, 7, 6],             // Sum: 26 (High >= 18)
    avoidance: [5, 4, 4, 5],         // Sum: 18 (High >= 14)
    collab: [2, 1, 2, 2],            // Sum: 7  (Low <= 10)
    expectedBadge: "HIGH_TARGET_MATCH",
  },
  {
    name: "The Anxious Escapist",
    demo: { demo_age: "22", demo_freq: "Multiple times a day", demo_rel: "Single", demo_hours: "8-14 hours" },
    aicds: [5, 6, 5, 5, 6, 5, 4, 6], // Sum: 42 (High >= 35)
    mspss: [6, 6, 5, 5],             // Sum: 22 (High >= 18)
    avoidance: [4, 4, 4, 4],         // Sum: 16 (High >= 14)
    collab: [2, 2, 2, 3],            // Sum: 9  (Low <= 10)
    expectedBadge: "HIGH_TARGET_MATCH",
  },
  {
    name: "The Frictionless Devotee",
    demo: { demo_age: "19", demo_freq: "Multiple times a day", demo_rel: "Single", demo_hours: "15+ hours" },
    aicds: [7, 7, 6, 6, 7, 6, 6, 7], // Sum: 52 (High >= 35)
    mspss: [7, 7, 7, 7],             // Sum: 28 (High >= 18)
    avoidance: [5, 5, 4, 5],         // Sum: 19 (High >= 14)
    collab: [1, 2, 2, 1],            // Sum: 6  (Low <= 10)
    expectedBadge: "HIGH_TARGET_MATCH",
  },
  {
    name: "The Emotionally Burned Student",
    demo: { demo_age: "21", demo_freq: "Daily", demo_rel: "In a relationship", demo_hours: "8-14 hours" },
    aicds: [5, 5, 4, 5, 5, 5, 4, 5], // Sum: 38 (High >= 35)
    mspss: [6, 5, 6, 5],             // Sum: 22 (High >= 18)
    avoidance: [4, 4, 3, 4],         // Sum: 15 (High >= 14)
    collab: [2, 3, 2, 3],            // Sum: 10 (Low <= 10)
    expectedBadge: "HIGH_TARGET_MATCH",
  },
  {
    name: "The Attachment Dependent",
    demo: { demo_age: "23", demo_freq: "Multiple times a day", demo_rel: "Single", demo_hours: "15+ hours" },
    aicds: [6, 6, 6, 5, 6, 6, 5, 6], // Sum: 46 (High >= 35)
    mspss: [6, 7, 6, 6],             // Sum: 25 (High >= 18)
    avoidance: [4, 5, 4, 4],         // Sum: 17 (High >= 14)
    collab: [2, 2, 2, 2],            // Sum: 8  (Low <= 10)
    expectedBadge: "HIGH_TARGET_MATCH",
  },
  {
    name: "The Safe Space Seeker",
    demo: { demo_age: "24", demo_freq: "Daily", demo_rel: "Single", demo_hours: "8-14 hours" },
    aicds: [5, 5, 4, 4, 5, 5, 4, 4], // Sum: 36 (High >= 35)
    mspss: [5, 6, 5, 5],             // Sum: 21 (High >= 18)
    avoidance: [4, 4, 3, 3],         // Sum: 14 (High >= 14)
    collab: [2, 2, 3, 2],            // Sum: 9  (Low <= 10)
    expectedBadge: "HIGH_TARGET_MATCH",
  },
  {
    name: "The Digital Companion Fanatic",
    demo: { demo_age: "18", demo_freq: "Multiple times a day", demo_rel: "Single", demo_hours: "15+ hours" },
    aicds: [7, 6, 6, 6, 7, 6, 5, 7], // Sum: 50 (High >= 35)
    mspss: [7, 6, 7, 6],             // Sum: 26 (High >= 18)
    avoidance: [5, 4, 4, 5],         // Sum: 18 (High >= 14)
    collab: [2, 2, 1, 2],            // Sum: 7  (Low <= 10)
    expectedBadge: "HIGH_TARGET_MATCH",
  },

  // --- ARCHETYPE 2: MODERATE MATCH - HIGH DEPENDENCE ONLY (🟡) (AICDS >= 35, Avoidance < 14) ---
  {
    name: "The Active AI Collaborator",
    demo: { demo_age: "22", demo_freq: "Daily", demo_rel: "In a relationship", demo_hours: "4-7 hours" },
    aicds: [5, 5, 5, 4, 5, 4, 4, 4], // Sum: 36 (High >= 35)
    mspss: [5, 5, 5, 4],             // Sum: 19 (High >= 18)
    avoidance: [3, 2, 3, 3],         // Sum: 11 (Avoidance < 14)
    collab: [4, 4, 3, 4],            // Sum: 15 (Normal collab)
    expectedBadge: "MODERATE_MATCH",
  },
  {
    name: "The Technical Heavy User",
    demo: { demo_age: "25", demo_freq: "Multiple times a day", demo_rel: "Married", demo_hours: "8-14 hours" },
    aicds: [6, 5, 5, 4, 6, 4, 3, 4], // Sum: 37 (High >= 35)
    mspss: [5, 5, 4, 5],             // Sum: 19 (High >= 18)
    avoidance: [3, 3, 2, 2],         // Sum: 10 (Avoidance < 14)
    collab: [4, 5, 4, 4],            // Sum: 17 (Normal collab)
    expectedBadge: "MODERATE_MATCH",
  },
  {
    name: "The Productive Academic User",
    demo: { demo_age: "21", demo_freq: "Daily", demo_rel: "Single", demo_hours: "4-7 hours" },
    aicds: [5, 5, 4, 5, 5, 4, 3, 4], // Sum: 35 (High >= 35)
    mspss: [5, 4, 5, 4],             // Sum: 18 (High >= 18)
    avoidance: [3, 3, 3, 3],         // Sum: 12 (Avoidance < 14)
    collab: [3, 4, 4, 3],            // Sum: 14 (Normal collab)
    expectedBadge: "MODERATE_MATCH",
  },

  // --- ARCHETYPE 3: MODERATE MATCH - HIGH AVOIDANCE ONLY (🟡) (Avoidance >= 14, AICDS < 35) ---
  {
    name: "The Silent Conflict Avoider",
    demo: { demo_age: "20", demo_freq: "Rarely (Monthly)", demo_rel: "Single", demo_hours: "Less than 1 hour" },
    aicds: [2, 2, 2, 2, 2, 2, 2, 2], // Sum: 16 (Low < 35)
    mspss: [2, 2, 2, 2],             // Sum: 8  (Low < 18)
    avoidance: [4, 4, 4, 4],         // Sum: 16 (High >= 14)
    collab: [2, 2, 2, 2],            // Sum: 8  (Low collab)
    expectedBadge: "MODERATE_MATCH",
  },
  {
    name: "The Traditional Peacekeeper",
    demo: { demo_age: "23", demo_freq: "Never", demo_rel: "In a relationship", demo_hours: "0 hours (Never)" },
    aicds: [1, 1, 1, 1, 1, 1, 1, 1], // Sum: 8  (Low < 35)
    mspss: [1, 1, 1, 1],             // Sum: 4  (Low < 18)
    avoidance: [4, 5, 4, 4],         // Sum: 17 (High >= 14)
    collab: [3, 3, 2, 3],            // Sum: 11 (Normal collab)
    expectedBadge: "MODERATE_MATCH",
  },
  {
    name: "The Offline Non-Confrontational",
    demo: { demo_age: "22", demo_freq: "Occasionally (Weekly)", demo_rel: "Other", demo_hours: "1-3 hours" },
    aicds: [3, 3, 2, 3, 3, 2, 2, 3], // Sum: 21 (Low < 35)
    mspss: [3, 3, 3, 2],             // Sum: 11 (Low < 18)
    avoidance: [4, 4, 4, 3],         // Sum: 15 (High >= 14)
    collab: [3, 2, 3, 2],            // Sum: 10 (Low collab)
    expectedBadge: "MODERATE_MATCH",
  },
  {
    name: "The Reserved Mediator",
    demo: { demo_age: "24", demo_freq: "Rarely (Monthly)", demo_rel: "Single", demo_hours: "Less than 1 hour" },
    aicds: [3, 2, 2, 2, 3, 2, 2, 2], // Sum: 18 (Low < 35)
    mspss: [3, 2, 2, 2],             // Sum: 9  (Low < 18)
    avoidance: [4, 4, 3, 4],         // Sum: 15 (High >= 14)
    collab: [3, 3, 3, 3],            // Sum: 12 (Normal collab)
    expectedBadge: "MODERATE_MATCH",
  },

  // --- ARCHETYPE 4: BASELINE / LOW MATCH (🟢) (AICDS < 35 AND Avoidance < 14) ---
  {
    name: "The Assertive Problem Solver",
    demo: { demo_age: "23", demo_freq: "Occasionally (Weekly)", demo_rel: "In a relationship", demo_hours: "1-3 hours" },
    aicds: [2, 2, 2, 2, 3, 2, 1, 2], // Sum: 16 (Low < 35)
    mspss: [3, 3, 2, 2],             // Sum: 10 (Low < 18)
    avoidance: [2, 2, 2, 2],         // Sum: 8  (Low < 14)
    collab: [5, 4, 5, 4],            // Sum: 18 (High collab)
    expectedBadge: "BASELINE_LOW_MATCH",
  },
  {
    name: "The Emotionally Resilient",
    demo: { demo_age: "24", demo_freq: "Daily", demo_rel: "Married", demo_hours: "1-3 hours" },
    aicds: [3, 3, 2, 2, 3, 2, 1, 2], // Sum: 18 (Low < 35)
    mspss: [3, 4, 3, 3],             // Sum: 13 (Low < 18)
    avoidance: [2, 2, 1, 2],         // Sum: 7  (Low < 14)
    collab: [5, 5, 4, 5],            // Sum: 19 (High collab)
    expectedBadge: "BASELINE_LOW_MATCH",
  },
  {
    name: "The Balanced Pragmatist",
    demo: { demo_age: "20", demo_freq: "Occasionally (Weekly)", demo_rel: "Single", demo_hours: "1-3 hours" },
    aicds: [3, 2, 2, 2, 3, 2, 2, 2], // Sum: 18 (Low < 35)
    mspss: [3, 3, 3, 3],             // Sum: 12 (Low < 18)
    avoidance: [3, 2, 2, 2],         // Sum: 9  (Low < 14)
    collab: [4, 4, 4, 4],            // Sum: 16 (High collab)
    expectedBadge: "BASELINE_LOW_MATCH",
  },
  {
    name: "The Independent Realist",
    demo: { demo_age: "22", demo_freq: "Rarely (Monthly)", demo_rel: "Single", demo_hours: "Less than 1 hour" },
    aicds: [2, 1, 1, 2, 2, 1, 1, 2], // Sum: 12 (Low < 35)
    mspss: [2, 2, 2, 2],             // Sum: 8  (Low < 18)
    avoidance: [2, 1, 2, 2],         // Sum: 7  (Low < 14)
    collab: [4, 4, 5, 4],            // Sum: 17 (High collab)
    expectedBadge: "BASELINE_LOW_MATCH",
  },
  {
    name: "The Direct Communicator",
    demo: { demo_age: "25", demo_freq: "Occasionally (Weekly)", demo_rel: "In a relationship", demo_hours: "1-3 hours" },
    aicds: [3, 2, 2, 2, 2, 2, 1, 2], // Sum: 16 (Low < 35)
    mspss: [2, 2, 2, 3],             // Sum: 9  (Low < 18)
    avoidance: [2, 2, 2, 3],         // Sum: 9  (Low < 14)
    collab: [4, 4, 4, 5],            // Sum: 17 (High collab)
    expectedBadge: "BASELINE_LOW_MATCH",
  },

  // --- ARCHETYPE 5: ATTENTION CHECK FAILURE (⚪) ---
  {
    name: "The Careless / Random Clicker",
    demo: { demo_age: "21", demo_freq: "Daily", demo_rel: "Single", demo_hours: "15+ hours" },
    aicds: [7, 7, 7, 7, 7, 7, 7, 7], // Sum: 56
    mspss: [7, 7, 7, 7],             // Sum: 28
    avoidance: [5, 5, 5, 5],         // Sum: 20
    collab: [1, 1, 1, 1],            // Sum: 4
    attention_check: 1,              // FAILED ATTENTION CHECK (expected 4 or pass)
    expectedBadge: "INVALID",
  },
];

async function seedAndVerifyPersonalities() {
  console.log("================================================================================");
  console.log("  IIT RESEARCH: MATHEMATICAL AUDIT & 20 PERSONALITIES SEEDER");
  console.log("================================================================================\n");

  let mathPassCount = 0;
  const submissionsToInsert = [];
  const integrityToInsert = [];

  console.log("1. AUDITING INDIVIDUAL SCALE MATHEMATICS & THRESHOLDS:\n");
  console.log(
    " # | Persona Name                  | AICDS (56) | Valid (28) | Avoid (20) | Collab (20) | Badge"
  );
  console.log(
    "---+-------------------------------+------------+------------+------------+-------------+-------------------"
  );

  personalities.forEach((p, idx) => {
    // 1. Calculate Sums
    const aicdsSum = p.aicds.reduce((a, b) => a + b, 0);
    const mspssSum = p.mspss.reduce((a, b) => a + b, 0);
    const avoidSum = p.avoidance.reduce((a, b) => a + b, 0);
    const collabSum = p.collab.reduce((a, b) => a + b, 0);

    // 2. Threshold checks
    const isHighDependence = aicdsSum >= 35;
    const isHighAvoidance = avoidSum >= 14;
    const isFailedCheck = p.attention_check !== undefined && p.attention_check !== 4 && p.attention_check !== "pass";

    // 3. Determine Badge
    let computedBadge = "BASELINE_LOW_MATCH";
    if (isFailedCheck) {
      computedBadge = "INVALID";
    } else if (isHighDependence && isHighAvoidance) {
      computedBadge = "HIGH_TARGET_MATCH";
    } else if (isHighDependence || isHighAvoidance) {
      computedBadge = "MODERATE_MATCH";
    }

    // 4. Verify Against Expected
    if (computedBadge !== p.expectedBadge) {
      console.error(`❌ MATH MISMATCH for "${p.name}": Expected ${p.expectedBadge}, got ${computedBadge}`);
    } else {
      mathPassCount++;
    }

    const badgeIcon =
      computedBadge === "HIGH_TARGET_MATCH"
        ? "🔴 High Target"
        : computedBadge === "MODERATE_MATCH"
        ? "🟡 Moderate"
        : computedBadge === "BASELINE_LOW_MATCH"
        ? "🟢 Baseline"
        : "⚪ Invalid";

    const num = String(idx + 1).padStart(2, " ");
    const namePadded = p.name.padEnd(29, " ");
    const aicdsStr = `${aicdsSum}/56`.padStart(10, " ");
    const validStr = `${mspssSum}/28`.padStart(10, " ");
    const avoidStr = `${avoidSum}/20`.padStart(10, " ");
    const collabStr = `${collabSum}/20`.padStart(11, " ");

    console.log(
      `${num} | ${namePadded} | ${aicdsStr} | ${validStr} | ${avoidStr} | ${collabStr} | ${badgeIcon}`
    );

    // Build Mongo Document
    const answers = { ...p.demo };
    p.aicds.forEach((val, i) => { answers[`aicds_${i + 1}`] = val; });
    p.mspss.forEach((val, i) => { answers[`mspss_${i + 1}`] = val; });
    p.avoidance.forEach((val, i) => { answers[`dutch_${i + 1}`] = val; });
    p.collab.forEach((val, i) => { answers[`dutch_${i + 5}`] = val; });
    if (p.attention_check !== undefined) {
      answers.attention_check = p.attention_check;
    }

    const responseId = `RES-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
    const hash = crypto.createHash("sha256").update(`persona_${idx}_${Date.now()}`).digest("hex");
    const submittedAt = new Date(Date.now() - (20 - idx) * 3600000 * 4); // staggered timestamps

    submissionsToInsert.push({
      responseId,
      answers,
      submittedAt,
      anonymizedHashSnippet: hash.substring(0, 8),
      recaptchaScore: p.attention_check ? 0.2 : 0.9,
    });

    integrityToInsert.push({
      hash,
      createdAt: submittedAt,
    });
  });

  console.log("\n--------------------------------------------------------------------------------");
  console.log(`Mathematical Audit: ${mathPassCount} / ${personalities.length} personality profiles verified 100% correct.\n`);

  // 2. Aggregate Dataset Mathematics
  const validProfiles = personalities.filter((p) => p.attention_check === undefined || p.attention_check === 4);
  const totalValid = validProfiles.length;
  const highCount = validProfiles.filter((p) => p.expectedBadge === "HIGH_TARGET_MATCH").length;
  const modCount = validProfiles.filter((p) => p.expectedBadge === "MODERATE_MATCH").length;
  const baseCount = validProfiles.filter((p) => p.expectedBadge === "BASELINE_LOW_MATCH").length;

  const totalAicds = validProfiles.reduce((acc, p) => acc + p.aicds.reduce((a, b) => a + b, 0), 0);
  const avgAicds = (totalAicds / totalValid).toFixed(1);

  console.log("2. AGGREGATE SUMMARY METRICS (EXPECTED DASHBOARD VALUES):");
  console.log(`- Total Submissions:        ${personalities.length}`);
  console.log(`- Total Valid Submissions:  ${totalValid}`);
  console.log(`- Excluded / Failed Checks: ${personalities.length - totalValid}`);
  console.log(`- High Target Match (🔴):   ${highCount} (${((highCount / totalValid) * 100).toFixed(1)}%)`);
  console.log(`- Moderate Match    (🟡):   ${modCount} (${((modCount / totalValid) * 100).toFixed(1)}%)`);
  console.log(`- Baseline Match    (🟢):   ${baseCount} (${((baseCount / totalValid) * 100).toFixed(1)}%)`);
  console.log(`- Average AICDS Score:      ${avgAicds} / 56\n`);

  // 3. Connect to MongoDB and Seed
  console.log("3. SEEDING INTO MONGODB ATLAS:");
  console.log(`Connecting to: ${uri.replace(/\/\/([^:]+):([^@]+)@/, "//***:***@")} ...`);

  const client = new MongoClient(uri);
  try {
    await client.connect();
    const db = client.db("iit_research");
    const responsesCol = db.collection("responses_collection");
    const integrityCol = db.collection("integrity_collection");

    // Clear previous responses for a clean, deterministic dataset
    console.log("Clearing existing mock records in 'responses_collection'...");
    await responsesCol.deleteMany({});
    await integrityCol.deleteMany({});

    console.log(`Inserting ${submissionsToInsert.length} scored personality records...`);
    await responsesCol.insertMany(submissionsToInsert);
    await integrityCol.insertMany(integrityToInsert);

    const countInDb = await responsesCol.countDocuments();
    console.log(`\n✓ SUCCESS: ${countInDb} personality responses successfully persisted in MongoDB Atlas!`);
  } catch (error) {
    console.error("MongoDB seeding error:", error);
    process.exit(1);
  } finally {
    await client.close();
  }
}

seedAndVerifyPersonalities();

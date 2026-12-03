import { MongoClient } from "mongodb";
import fs from "fs";

// Simple manual .env parser if not already in process.env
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

const LIKERT_7_OPTIONS = [
  { value: 1, label: "1 - Strongly Disagree" },
  { value: 2, label: "2 - Disagree" },
  { value: 3, label: "3 - Somewhat Disagree" },
  { value: 4, label: "4 - Neutral" },
  { value: 5, label: "5 - Somewhat Agree" },
  { value: 6, label: "6 - Agree" },
  { value: 7, label: "7 - Strongly Agree" },
];

const LIKERT_5_OPTIONS = [
  { value: 1, label: "1 - Not at all" },
  { value: 2, label: "2 - Slightly" },
  { value: 3, label: "3 - Moderately" },
  { value: 4, label: "4 - Considerably" },
  { value: 5, label: "5 - Very much" },
];

const surveySections = [
  {
    id: "demo",
    title: "Part 1: General Background",
    description: "A few basic questions to understand your background and AI chatbot usage.",
    order: 1,
  },
  {
    id: "aicds",
    title: "Part 2: Your AI Chatbot Habits",
    description: "How you interact with your primary AI chatbot in daily life.",
    order: 2,
  },
  {
    id: "mspss",
    title: "Part 3: Comfort & Emotional Support from AI",
    description: "How supported or understood you feel when chatting with your primary AI chatbot.",
    prompt: "Think about the AI chatbot you use most often when answering these questions:",
    order: 3,
  },
  {
    id: "dutch",
    title: "Part 4: Handling Everyday Disagreements",
    description: "How you typically handle differences of opinion or conflict in real life.",
    prompt: "Think about how you typically handle disagreements or friction with your real-life friends, family, or romantic partners:",
    order: 4,
  },
];

const standardQuestions = [
  // SECTION 1: Demographic, Screening & Moderators (8 items)
  {
    id: "demo_age",
    sectionId: "demo",
    sectionTitle: "Part 1: General Background",
    order: 1,
    text: "What is your current age? (Target age group: 18–25 years)",
    type: "radio",
    required: true,
    options: [
      { value: "Under 18", label: "Under 18" },
      { value: "18", label: "18 years" },
      { value: "19", label: "19 years" },
      { value: "20", label: "20 years" },
      { value: "21", label: "21 years" },
      { value: "22", label: "22 years" },
      { value: "23", label: "23 years" },
      { value: "24", label: "24 years" },
      { value: "25", label: "25 years" },
      { value: "Over 25", label: "Over 25" },
    ],
  },
  {
    id: "demo_gender",
    sectionId: "demo",
    sectionTitle: "Part 1: General Background",
    order: 2,
    text: "What is your gender? (Optional)",
    type: "radio",
    required: false,
    options: [
      { value: "Male", label: "Male" },
      { value: "Female", label: "Female" },
      { value: "Non-binary / Other", label: "Non-binary / Other" },
      { value: "Prefer not to say", label: "Prefer not to say" },
    ],
  },
  {
    id: "demo_status",
    sectionId: "demo",
    sectionTitle: "Part 1: General Background",
    order: 3,
    text: "What is your current educational or occupational status?",
    type: "radio",
    required: true,
    options: [
      { value: "Undergraduate", label: "Undergraduate" },
      { value: "Postgraduate", label: "Postgraduate" },
      { value: "Employed", label: "Employed" },
      { value: "Other", label: "Other" },
    ],
  },
  {
    id: "demo_platform",
    sectionId: "demo",
    sectionTitle: "Part 1: General Background",
    order: 4,
    text: "Which AI chatbot platform do you use most frequently?",
    type: "radio",
    required: true,
    options: [
      { value: "ChatGPT", label: "ChatGPT" },
      { value: "Gemini", label: "Gemini" },
      { value: "Claude", label: "Claude" },
      { value: "Copilot", label: "Copilot" },
      { value: "Character.AI", label: "Character.AI" },
      { value: "Replika", label: "Replika" },
      { value: "Other", label: "Other" },
    ],
  },
  {
    id: "demo_purpose",
    sectionId: "demo",
    sectionTitle: "Part 1: General Background",
    order: 5,
    text: "What is your primary purpose for using an AI chatbot?",
    type: "radio",
    required: true,
    options: [
      { value: "Academic/Work", label: "Academic / Work" },
      { value: "Information/Problem-Solving", label: "Information / Problem-Solving" },
      { value: "Personal Advice", label: "Personal Advice" },
      { value: "Emotional Support/Companionship", label: "Emotional Support / Companionship" },
      { value: "Entertainment", label: "Entertainment" },
      { value: "Other", label: "Other" },
    ],
  },
  {
    id: "demo_freq",
    sectionId: "demo",
    sectionTitle: "Part 1: General Background",
    order: 6,
    text: "How often do you interact with AI chatbots (e.g., ChatGPT, Gemini, Character.AI, Replika)?",
    type: "radio",
    required: true,
    options: [
      { value: "Never", label: "Never" },
      { value: "Rarely (Monthly)", label: "Rarely (Monthly)" },
      { value: "Occasionally (Weekly)", label: "Occasionally (Weekly)" },
      { value: "Daily", label: "Daily" },
      { value: "Multiple times a day", label: "Multiple times a day" },
    ],
  },
  {
    id: "demo_hours",
    sectionId: "demo",
    sectionTitle: "Part 1: General Background",
    order: 7,
    text: "On average, how many hours per week do you spend chatting with an AI chatbot?",
    type: "radio",
    required: true,
    options: [
      { value: "0 hours (Never)", label: "0 hours (Never)" },
      { value: "Less than 1 hour", label: "Less than 1 hour" },
      { value: "1-3 hours", label: "1–3 hours" },
      { value: "4-7 hours", label: "4–7 hours" },
      { value: "8-14 hours", label: "8–14 hours" },
      { value: "15+ hours", label: "15+ hours" },
    ],
  },
  {
    id: "demo_rel",
    sectionId: "demo",
    sectionTitle: "Part 1: General Background",
    order: 8,
    text: "Which of the following best describes your relationship status?",
    type: "radio",
    required: true,
    options: [
      { value: "Single", label: "Single" },
      { value: "In a committed relationship", label: "In a relationship" },
      { value: "Married", label: "Married" },
      { value: "Other", label: "Other" },
    ],
  },

  // SECTION 2: AICDS (8 items) - 7-point Likert
  ...[
    "I find myself thinking about my primary AI chatbot even when I am not interacting with it.",
    "I feel a strong urge to interact with my primary AI chatbot when I am stressed, anxious, or upset.",
    "I have attempted to reduce the amount of time I spend talking to my primary AI chatbot but have been unsuccessful.",
    "I feel restless, irritable, or anxious when I am temporarily unable to access my primary AI chatbot.",
    "I frequently spend more time interacting with my primary AI chatbot than I initially intended to.",
    "I increasingly prefer talking to my primary AI chatbot over spending time with my real-life friends, family, or partner.",
    "My reliance on my primary AI chatbot has caused friction or problems in my offline human relationships.",
    "I use my primary AI chatbot specifically as a way to escape from real-world problems or numb negative emotions.",
  ].map((text, idx) => ({
    id: `aicds_${idx + 1}`,
    sectionId: "aicds",
    sectionTitle: "Part 2: Your AI Chatbot Habits",
    order: 10 + idx,
    text,
    type: "radio",
    required: true,
    scaleMin: 1,
    scaleMax: 7,
    options: LIKERT_7_OPTIONS,
  })),

  // SECTION 3: Adapted MSPSS (4 items) + Attention Check (1 item) - 7-point Likert
  ...[
    "My primary AI chatbot is always around when I am in need of emotional support.",
    "I have a safe space to share my deepest joys and sorrows with my primary AI chatbot.",
  ].map((text, idx) => ({
    id: `mspss_${idx + 1}`,
    sectionId: "mspss",
    sectionTitle: "Part 3: Comfort & Emotional Support from AI",
    sectionPrompt: "Think about the AI chatbot you use most often when answering these questions:",
    order: 20 + idx,
    text,
    type: "radio",
    required: true,
    scaleMin: 1,
    scaleMax: 7,
    options: LIKERT_7_OPTIONS,
  })),
  {
    id: "attention_check",
    sectionId: "mspss",
    sectionTitle: "Part 3: Comfort & Emotional Support from AI",
    sectionPrompt: "Think about the AI chatbot you use most often when answering these questions:",
    order: 22,
    text: "To confirm you are reading carefully, please select '4 - Neutral' for this statement.",
    type: "radio",
    required: true,
    scaleMin: 1,
    scaleMax: 7,
    options: LIKERT_7_OPTIONS,
  },
  ...[
    "My primary AI chatbot is a real and highly effective source of comfort to me.",
    "I feel that my primary AI chatbot genuinely understands and cares about my feelings.",
  ].map((text, idx) => ({
    id: `mspss_${idx + 3}`,
    sectionId: "mspss",
    sectionTitle: "Part 3: Comfort & Emotional Support from AI",
    sectionPrompt: "Think about the AI chatbot you use most often when answering these questions:",
    order: 23 + idx,
    text,
    type: "radio",
    required: true,
    scaleMin: 1,
    scaleMax: 7,
    options: LIKERT_7_OPTIONS,
  })),

  // SECTION 4: DUTCH (8 items) - 5-point Likert
  ...[
    "I actively avoid confrontations about our differences.",
    "I avoid differences of opinion as much as possible.",
    "I try to make our differences loom less severe rather than addressing them directly.",
    "I try to avoid any confrontation with the other person.",
  ].map((text, idx) => ({
    id: `dutch_${idx + 1}`,
    sectionId: "dutch",
    sectionTitle: "Part 4: Handling Everyday Disagreements",
    sectionPrompt: "Think about how you typically handle disagreements or friction with your real-life friends, family, or romantic partners:",
    order: 30 + idx,
    text,
    type: "radio",
    required: true,
    scaleMin: 1,
    scaleMax: 5,
    options: LIKERT_5_OPTIONS,
  })),
  ...[
    "I examine issues deeply until I find a solution that really satisfies me and the other party.",
    "I stand up for my own goals and interests while also actively supporting the other person's goals.",
    "I examine ideas from both sides to find a mutually optimal solution.",
    "I work out a solution that serves my own as well as the other's interests as well as possible.",
  ].map((text, idx) => ({
    id: `dutch_${idx + 5}`,
    sectionId: "dutch",
    sectionTitle: "Part 4: Handling Everyday Disagreements",
    sectionPrompt: "Think about how you typically handle disagreements or friction with your real-life friends, family, or romantic partners:",
    order: 34 + idx,
    text,
    type: "radio",
    required: true,
    scaleMin: 1,
    scaleMax: 5,
    options: LIKERT_5_OPTIONS,
  })),
];

async function seedDatabase() {
  console.log("Connecting to MongoDB Atlas...");
  const client = new MongoClient(uri, { serverSelectionTimeoutMS: 25000 });

  try {
    await client.connect();
    const db = client.db("iit_research");
    const questionsCol = db.collection("questions_collection");
    const sectionsCol = db.collection("sections_collection");

    console.log("Syncing sections in 'sections_collection'...");
    const sectionIds = surveySections.map((s) => s.id);
    await sectionsCol.deleteMany({ id: { $nin: sectionIds } });
    for (const section of surveySections) {
      await sectionsCol.updateOne({ id: section.id }, { $set: section }, { upsert: true });
    }
    console.log(`✓ Seeded ${surveySections.length} sections successfully.`);

    console.log("Syncing questions in 'questions_collection'...");
    const questionIds = standardQuestions.map((q) => q.id);
    await questionsCol.deleteMany({ id: { $nin: questionIds } });
    for (const q of standardQuestions) {
      await questionsCol.updateOne({ id: q.id }, { $set: q }, { upsert: true });
    }
    console.log(`✓ Seeded ${standardQuestions.length} questions successfully into MongoDB.`);

    console.log("Ensuring indexes on 'sections_collection' and 'questions_collection'...");
    await Promise.all([
      sectionsCol.createIndex({ order: 1 }),
      sectionsCol.createIndex({ id: 1 }, { unique: true }),
      questionsCol.createIndex({ order: 1 }),
      questionsCol.createIndex({ id: 1 }, { unique: true }),
    ]);
    console.log("✓ Indexes ensured.");

    const totalQuestionsInDb = await questionsCol.countDocuments();
    const totalSectionsInDb = await sectionsCol.countDocuments();
    console.log(`\nVerification:\n- Questions in DB: ${totalQuestionsInDb}\n- Sections in DB: ${totalSectionsInDb}`);
  } catch (error) {
    console.error("Seeding failed with error:", error);
    process.exit(1);
  } finally {
    await client.close();
  }
}

seedDatabase();

import { NextResponse } from "next/server";
import { ensureIndexes, getCollections } from "@/lib/mongodb";
import { Question, SurveySection, standardQuestions, surveySections } from "@/lib/questions";

export const dynamic = "force-dynamic";

const CACHE_TTL_MS = 5 * 60 * 1000;
const DB_TIMEOUT_MS = 4000;

interface QuestionsCacheEntry {
  sections: SurveySection[];
  questions: Question[];
  expiresAt: number;
}

declare global {
  // eslint-disable-next-line no-var
  var _questionsApiCache: QuestionsCacheEntry | undefined;
  // eslint-disable-next-line no-var
  var _questionsFetchInFlight: Promise<QuestionsCacheEntry | null> | undefined;
}

async function fetchAndCacheFromMongo(): Promise<QuestionsCacheEntry | null> {
  if (!global._questionsFetchInFlight) {
    global._questionsFetchInFlight = (async () => {
      try {
        const { questions: questionsCol, sections: sectionsCol } = await getCollections();
        void ensureIndexes();

        const [sectionDocs, questionDocs] = await Promise.all([
          sectionsCol
            .find({}, { projection: { _id: 0 } })
            .sort({ order: 1 })
            .toArray(),
          questionsCol
            .find({}, { projection: { _id: 0 } })
            .sort({ order: 1 })
            .toArray(),
        ]);

        const sections =
          sectionDocs.length > 0 ? (sectionDocs as unknown as SurveySection[]) : surveySections;
        const questions =
          questionDocs.length > 0 ? (questionDocs as unknown as Question[]) : standardQuestions;

        if (questionDocs.length > 0) {
          const entry: QuestionsCacheEntry = {
            sections,
            questions,
            expiresAt: Date.now() + CACHE_TTL_MS,
          };
          global._questionsApiCache = entry;
          return entry;
        }
        return null;
      } catch (error) {
        console.error("Error loading questions from MongoDB, using fallback:", error);
        return null;
      } finally {
        global._questionsFetchInFlight = undefined;
      }
    })();
  }

  return global._questionsFetchInFlight;
}

export async function GET() {
  const cached = global._questionsApiCache;
  if (cached) {
    // Serve cached data immediately; refresh in background if TTL has elapsed.
    if (Date.now() > cached.expiresAt) {
      void fetchAndCacheFromMongo();
    }
    return NextResponse.json(
      {
        success: true,
        source: "mongodb",
        cached: true,
        sections: cached.sections,
        questions: cached.questions,
      },
      {
        headers: {
          "Cache-Control": "public, s-maxage=300, stale-while-revalidate=3600",
        },
      }
    );
  }

  let timeoutId: ReturnType<typeof setTimeout> | undefined;
  const fresh = await Promise.race<QuestionsCacheEntry | null>([
    fetchAndCacheFromMongo(),
    new Promise<null>((resolve) => {
      timeoutId = setTimeout(() => resolve(null), DB_TIMEOUT_MS);
    }),
  ]);
  if (timeoutId) clearTimeout(timeoutId);

  if (fresh) {
    return NextResponse.json(
      {
        success: true,
        source: "mongodb",
        cached: false,
        sections: fresh.sections,
        questions: fresh.questions,
      },
      {
        headers: {
          "Cache-Control": "public, s-maxage=300, stale-while-revalidate=3600",
        },
      }
    );
  }

  return NextResponse.json(
    {
      success: true,
      source: "fallback",
      sections: surveySections,
      questions: standardQuestions,
    },
    {
      headers: {
        "Cache-Control": "no-store",
      },
    }
  );
}

import { withOwner } from '@/lib/owner';
export const maxDuration = 300;
import { NextRequest, NextResponse } from 'next/server';
import { database } from '@/lib/database';
import { ai, AI_TEXT_OPTIONS } from '@/lib/ai';
import {
  validGroup,
  workbenchGroups,
  topicContext,
} from '@/lib/workbench-learning';

// GET — fetch or generate workbench content for a group
async function prepareLesson(
  request: NextRequest,
  { params }: { params: Promise<{ documentId: string }> },
) {
  try {
    const { documentId } = await params;
    const groupName = request.nextUrl.searchParams.get('group');

    if (!validGroup(groupName)) {
      return NextResponse.json(
        { error: 'group query param required' },
        { status: 400 },
      );
    }

    const { data: doc } = await database
      .from('documents')
      .select('content, filename')
      .eq('id', documentId)
      .maybeSingle();

    if (!doc)
      return NextResponse.json(
        { error: 'Document not found.' },
        { status: 404 },
      );

    const { data: existing } = await database
      .from('workbench_content')
      .select('*')
      .eq('document_id', documentId)
      .eq('group_name', groupName)
      .maybeSingle();

    if (existing) {
      return NextResponse.json(existing);
    }

    const { data: graph } = await database
      .from('concept_graphs')
      .select('nodes')
      .eq('document_id', documentId)
      .maybeSingle();

    if (!graph) {
      return NextResponse.json(
        { error: 'Concept graph not found' },
        { status: 404 },
      );
    }

    const { groups } = workbenchGroups({ nodes: graph.nodes, edges: [] });
    const groupNodes = groups.get(groupName) ?? [];

    if (groupNodes.length === 0) {
      return NextResponse.json(
        { error: 'No nodes found in this group' },
        { status: 404 },
      );
    }

    const docContext = doc?.content
      ? topicContext(doc.content, groupNodes)
      : '';
    const conceptList = groupNodes
      .map((n) => `- "${n.label}": ${n.definition}`)
      .join('\n');
    const response = await ai.chat.completions.create({
      ...AI_TEXT_OPTIONS,
      messages: [
        {
          role: 'system',
          content: `You are an expert educator creating deep-study content for a group of related concepts. Generate content that teaches these concepts together, emphasizing how they connect.

You MUST respond with valid JSON in exactly this format:
{
  "brief": "Educational explanation in sectioned HTML (see rules below).",
  "glossary": [
    { "term": "Key Term", "definition": "Short plain-language definition.", "context": "Example sentence using the term naturally." }
  ],
  "inquiry_questions": [
    {
      "question": "A Socratic question testing understanding. Use <strong> tags to highlight key terms.",
      "idealAnswer": "Expected answer in 1-3 sentences",
      "hints": ["Directional hint pointing to the right section", "Aggressive hint that nearly gives the answer away"],
      "keyTerms": ["term1", "term2", "term3"],
      "briefSection": "Title of the <h3> section containing the answer"
    }
  ],
  "application_questions": [
    { "question": "A new source-grounded scenario requiring prediction, comparison, or explaining a failure.", "idealAnswer": "Reasoning and expected conclusion.", "hints": ["One directional hint"], "keyTerms": [], "briefSection": "" }
  ],
  "faded_blanks": [
    {
      "textBefore": "Text before the blank: ",
      "answer": "key term or phrase",
      "textAfter": " continues with context."
    }
  ],
  "engineering_problems": [
    {
      "problem": "A quantitative problem requiring calculation.",
      "givenData": ["mass = 5 kg", "velocity = 10 m/s"],
      "answer": 250,
      "unit": "J",
      "tolerance": 5,
      "solutionSteps": ["Step 1: ...", "Step 2: ...", "Step 3: ..."]
    }
  ],
  "requiredConcepts": ["concept label 1", "concept label 2"],
  "optionalConcepts": ["concept label 3"]
}

Rules:
- BRIEF FORMAT: Structure the brief as 3-5 short sections with <h3> headings and concise paragraphs.
- LANGUAGE STYLE: Write clearly and accessibly.
- Every inquiry question must be answerable from the brief.
- Generate 4 inquiry questions, 2 application_questions, and 3 faded blanks.
- Keep the brief to 300-500 words: the core idea, a concrete worked example with reasoning, and a common misconception. Include how these concepts connect. Avoid repeated definitions.
- Inquiry questions test explanation and causal reasoning, not copying a sentence. Do not bold or reveal the answer inside a question.
- Application questions must use a new situation, compare related concepts, or predict what fails when assumptions change. Include the essential reasoning in idealAnswer. Never require unsupported outside knowledge.
- Hints should guide reasoning without giving away the answer.
- Include all facts needed for practice in the brief. Keep examples and explanations aligned to the uploaded source.
- engineering_problems: Generate 2–3 quantitative problems if the source supports calculations; otherwise set to [].
- Classify concepts as REQUIRED or OPTIONAL.
- Respond ONLY with the JSON object.`,
        },
        {
          role: 'user',
          content: `Generate group study content for the "${groupName}" concept group.

Concepts in this group:
${conceptList}

${docContext ? `Document context (from "${doc?.filename}"):\n${docContext}` : ''}`,
        },
      ],
      response_format: { type: 'json_object' },
      temperature: 0.7,
      max_completion_tokens: 5000,
    });

    const content = response.choices[0]?.message?.content;
    if (!content) {
      throw new Error('No content from OpenAI API');
    }

    const parsed = JSON.parse(content) as {
      brief?: string;
      glossary?: { term: string; definition: string; context: string }[];
      inquiry_questions?: {
        question: string;
        idealAnswer: string;
        hints: string[];
        keyTerms?: string[];
        briefSection?: string;
      }[];
      application_questions?: import('@/types').InquiryQuestion[];
      faded_blanks?: {
        textBefore: string;
        answer: string;
        textAfter: string;
      }[];
      engineering_problems?: {
        problem: string;
        givenData: string[];
        answer: number;
        unit: string;
        tolerance: number;
        solutionSteps: string[];
      }[];
      requiredConcepts?: string[];
    };

    if (
      !parsed.brief?.trim() ||
      !Array.isArray(parsed.inquiry_questions) ||
      parsed.inquiry_questions.length < 2 ||
      parsed.inquiry_questions.some(
        (q) =>
          !q ||
          typeof q.question !== 'string' ||
          typeof q.idealAnswer !== 'string' ||
          !q.idealAnswer.trim(),
      ) ||
      !Array.isArray(parsed.application_questions) ||
      parsed.application_questions.length < 2 ||
      parsed.application_questions.some(
        (q) =>
          !q ||
          typeof q.question !== 'string' ||
          typeof q.idealAnswer !== 'string' ||
          !q.idealAnswer.trim(),
      )
    )
      throw new Error(
        'The lesson did not contain usable practice. Please retry.',
      );
    const inquiryQuestions = (parsed.inquiry_questions || []).map((q) => ({
      ...q,
      hints: Array.isArray(q.hints)
        ? q.hints.filter((h) => typeof h === 'string')
        : [],
      keyTerms: Array.isArray(q.keyTerms)
        ? q.keyTerms.filter((t) => typeof t === 'string')
        : [],
      briefSection: q.briefSection ?? '',
    }));

    const applicationQuestions = parsed
      .application_questions!.slice(0, 2)
      .map((q) => ({
        ...q,
        hints: Array.isArray(q.hints)
          ? q.hints.filter((h) => typeof h === 'string')
          : [],
        keyTerms: [],
        briefSection: typeof q.briefSection === 'string' ? q.briefSection : '',
      }));
    const engineeringProblems = (
      Array.isArray(parsed.engineering_problems)
        ? parsed.engineering_problems
        : []
    ).filter(
      (p) =>
        p &&
        typeof p.problem === 'string' &&
        Number.isFinite(p.answer) &&
        Number.isFinite(p.tolerance) &&
        p.tolerance >= 0 &&
        typeof p.unit === 'string' &&
        Array.isArray(p.givenData) &&
        p.givenData.every((v) => typeof v === 'string') &&
        Array.isArray(p.solutionSteps) &&
        p.solutionSteps.every((v) => typeof v === 'string'),
    );
    const glossary = (
      Array.isArray(parsed.glossary) ? parsed.glossary : []
    ).filter(
      (entry) =>
        entry &&
        typeof entry.term === 'string' &&
        typeof entry.definition === 'string' &&
        typeof entry.context === 'string',
    );
    const fadedBlanks = (
      Array.isArray(parsed.faded_blanks) ? parsed.faded_blanks : []
    ).filter(
      (blank) =>
        blank &&
        typeof blank.textBefore === 'string' &&
        typeof blank.answer === 'string' &&
        typeof blank.textAfter === 'string',
    );
    const labelToId = new Map(
      groupNodes.map((n) => [n.label.toLowerCase(), n.id]),
    );
    const requiredNodeIds = (
      Array.isArray(parsed.requiredConcepts) ? parsed.requiredConcepts : []
    )
      .filter((l) => typeof l === 'string')
      .map((l) => labelToId.get(l.toLowerCase()))
      .filter((id: string | undefined): id is string => !!id);

    const finalRequired =
      requiredNodeIds.length > 0
        ? requiredNodeIds
        : groupNodes.map((n) => n.id);

    const { data: saved, error: saveError } = await database
      .from('workbench_content')
      .insert({
        document_id: documentId,
        group_name: groupName,
        brief_html: parsed.brief || '',
        inquiry_questions: inquiryQuestions,
        application_questions: applicationQuestions,
        faded_blanks: fadedBlanks,
        engineering_problems: engineeringProblems,
        glossary,
        node_ids: groupNodes.map((n) => n.id),
        required_node_ids: finalRequired,
      })
      .select()
      .single();

    if (saveError) {
      if (saveError.code === '23505') {
        const { data: racedContent, error: refetchError } = await database
          .from('workbench_content')
          .select('*')
          .eq('document_id', documentId)
          .eq('group_name', groupName)
          .maybeSingle();

        if (refetchError) {
          throw refetchError;
        }

        if (racedContent) {
          return NextResponse.json(racedContent);
        }
      }

      throw saveError;
    }

    return NextResponse.json(saved);
  } catch (error) {
    console.error('Workbench content error:', error);
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : 'Failed to load content',
      },
      { status: 500 },
    );
  }
}

// Share concurrent renders/retries on this server; the existing unique key also
// protects persistence if separate server instances finish simultaneously.
const preparing = new Map<string, Promise<{ status: number; body: unknown }>>();
async function handleGET(
  request: NextRequest,
  context: { params: Promise<{ documentId: string }> },
) {
  const { documentId } = await context.params;
  const group = request.nextUrl.searchParams.get('group');
  if (!validGroup(group))
    return NextResponse.json(
      { error: 'Choose a topic from the workbench.' },
      { status: 400 },
    );
  const key = JSON.stringify([documentId, group]);
  let pending = preparing.get(key);
  if (!pending) {
    pending = prepareLesson(request, context).then(async (response) => ({
      status: response.status,
      body: await response.json(),
    }));
    preparing.set(key, pending);
    void pending.finally(() => preparing.delete(key)).catch(() => {});
  }
  const result = await pending;
  return NextResponse.json(result.body, { status: result.status });
}
async function handlePOST() {
  return NextResponse.json(
    {
      error:
        'Use the learning session to record practice; reading alone does not demonstrate recall.',
    },
    { status: 410 },
  );
}

export const GET = withOwner(handleGET);
export const POST = withOwner(handlePOST);

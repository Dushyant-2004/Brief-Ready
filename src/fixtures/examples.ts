import type {
  AnalysisResult,
  ClarificationQuestion,
  ExtractedRequirement,
  MissingInformation,
  ProjectRequest,
} from "@/lib/models";

type Item = [description: string, quote: string, tentative?: boolean];
type Gap = [description: string, deliverable?: boolean];
type Question = [
  requirementId: string,
  prompt: string,
  priority: ClarificationQuestion["priority"],
];

function fixture(
  request: ProjectRequest,
  items: Item[],
  gaps: Gap[],
  questions: Question[],
): AnalysisResult {
  const requirements = items.map<ExtractedRequirement>(
    ([description, quote, tentative], index) => {
      const start = request.text.indexOf(quote);
      if (start < 0) throw new Error("Invalid fixture source range.");
      return {
        id: "r" + index,
        description,
        classification: tentative ? "unclear" : "confirmed",
        evidence: { quote, start, end: start + quote.length },
        deliverable: true,
      };
    },
  );
  const missing = gaps.map<MissingInformation>(
    ([description, deliverable = false], index) => ({
      id: "m" + index,
      description,
      classification: "missing",
      deliverable,
    }),
  );
  return {
    request,
    requirements: [...requirements, ...missing],
    answers: [],
    questions: questions.map(([requirementId, prompt, priority]) => ({
      id: "q-" + requirementId,
      requirementId,
      prompt,
      priority,
    })),
  };
}

export const examples = [
  fixture(
    {
      id: "bakery",
      title: "Bakery website",
      text: "We need a website for our bakery. Add a menu and maybe online orders. Can it go live by Friday?",
    },
    [
      ["Build a bakery website.", "a website for our bakery"],
      ["Display the bakery menu.", "Add a menu"],
      ["Support online ordering.", "maybe online orders", true],
    ],
    [
      ["Exact launch date"],
      ["Deadline flexibility"],
      ["Menu content ownership"],
    ],
    [
      ["r2", "Should customers be able to place orders online?", "high"],
      ["m0", "What calendar date are you targeting for launch?", "high"],
      ["m1", "How flexible is the launch deadline?", "medium"],
      ["m2", "Who will supply the menu content?", "medium"],
    ],
  ),
  fixture(
    {
      id: "shop",
      title: "E-commerce application",
      text: "Build a shop for our ceramics with a product catalogue and card checkout. We might want gift wrapping. Delivery details are still open.",
    },
    [
      ["Build a ceramics shop.", "Build a shop for our ceramics"],
      ["Display a product catalogue.", "a product catalogue"],
      ["Accept card payments.", "card checkout"],
      ["Offer gift wrapping.", "might want gift wrapping", true],
    ],
    [["Delivery regions"], ["Shipping charges"]],
    [
      ["m0", "Which regions will the shop deliver to?", "high"],
      ["m1", "How will shipping charges be calculated?", "medium"],
      ["r3", "Should gift wrapping be included at launch?", "low"],
    ],
  ),
  fixture(
    {
      id: "studio",
      title: "Business landing page",
      text: "Our architecture studio needs a landing page with a project gallery. Maybe include a contact form. We have photos but haven't picked the projects yet.",
    },
    [
      ["Create a landing page for the architecture studio.", "a landing page"],
      ["Include a project gallery.", "a project gallery"],
      ["Include a contact form.", "Maybe include a contact form", true],
    ],
    [["Project selection"], ["Launch date"]],
    [
      ["m0", "Which projects should appear in the gallery?", "high"],
      ["r2", "Do you want a contact form on the page?", "medium"],
      ["m1", "When should the page launch?", "low"],
    ],
  ),
];

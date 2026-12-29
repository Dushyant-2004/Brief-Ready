import http from "node:http";

const emptyProvider = {
  projectTitle: "Project request",
  summary: "",
  confirmedRequirements: [],
  unclearRequirements: [],
  missingInformation: [],
  clarificationQuestions: [],
  contradictions: [],
  exclusions: [],
};

const fixtures = {
  bakery: {
    ...emptyProvider,
    projectTitle: "Bakery website",
    summary: "The bakery needs a website with a menu and a possible online ordering feature.",
    confirmedRequirements: [
      {
        id: "c1",
        category: "deliverable",
        description: "Build a bakery website.",
        sourceQuote: "a website for our bakery",
      },
      {
        id: "c2",
        category: "deliverable",
        description: "Display the bakery menu.",
        sourceQuote: "Add a menu",
      },
    ],
    unclearRequirements: [
      {
        id: "u1",
        category: "deliverable",
        description: "Support online ordering.",
        sourceQuote: "maybe online orders",
        reason: "The client used tentative language for online ordering.",
      },
    ],
    missingInformation: [
      {
        id: "m1",
        category: "deadline",
        description: "Exact launch date",
        impact: "The launch date affects scope and delivery planning.",
      },
      {
        id: "m2",
        category: "deadline",
        description: "Deadline flexibility",
        impact: "Flexibility affects scheduling and feasibility.",
      },
      {
        id: "m3",
        category: "responsibility",
        description: "Menu content ownership",
        impact: "Content ownership affects handover and launch readiness.",
      },
    ],
    clarificationQuestions: [
      {
        id: "q1",
        question: "Should customers be able to place orders online?",
        priority: "high",
        relatedRequirementId: "u1",
        reason: "Online ordering is currently optional.",
      },
      {
        id: "q2",
        question: "What calendar date are you targeting for launch?",
        priority: "high",
        relatedRequirementId: "m1",
        reason: "The deadline is not a concrete date.",
      },
      {
        id: "q3",
        question: "How flexible is the launch deadline?",
        priority: "medium",
        relatedRequirementId: "m2",
        reason: "Flexibility was not specified.",
      },
      {
        id: "q4",
        question: "Who will supply the menu content?",
        priority: "medium",
        relatedRequirementId: "m3",
        reason: "Content ownership is open.",
      },
    ],
  },
  shop: {
    ...emptyProvider,
    projectTitle: "E-commerce application",
    summary: "The ceramics shop needs a product catalogue, card checkout and a possible gift wrapping option.",
    confirmedRequirements: [
      {
        id: "c1",
        category: "deliverable",
        description: "Build a ceramics shop.",
        sourceQuote: "Build a shop for our ceramics",
      },
      {
        id: "c2",
        category: "deliverable",
        description: "Display a product catalogue.",
        sourceQuote: "a product catalogue",
      },
      {
        id: "c3",
        category: "feature",
        description: "Accept card payments.",
        sourceQuote: "card checkout",
      },
    ],
    unclearRequirements: [
      {
        id: "u1",
        category: "deliverable",
        description: "Offer gift wrapping.",
        sourceQuote: "might want gift wrapping",
        reason: "Gift wrapping is tentative.",
      },
    ],
    missingInformation: [
      {
        id: "m1",
        category: "scope",
        description: "Delivery regions",
        impact: "Delivery regions affect shipping and checkout scope.",
      },
      {
        id: "m2",
        category: "feature",
        description: "Shipping charges",
        impact: "Shipping charges affect checkout behaviour.",
      },
    ],
    clarificationQuestions: [
      {
        id: "q1",
        question: "Which regions will the shop deliver to?",
        priority: "high",
        relatedRequirementId: "m1",
        reason: "Delivery regions are open.",
      },
      {
        id: "q2",
        question: "How will shipping charges be calculated?",
        priority: "medium",
        relatedRequirementId: "m2",
        reason: "Shipping charges are undecided.",
      },
      {
        id: "q3",
        question: "Should gift wrapping be included at launch?",
        priority: "low",
        relatedRequirementId: "u1",
        reason: "Gift wrapping is optional.",
      },
    ],
  },
  studio: {
    ...emptyProvider,
    projectTitle: "Business landing page",
    summary: "The architecture studio needs a landing page with a project gallery and a possible contact form.",
    confirmedRequirements: [
      {
        id: "c1",
        category: "deliverable",
        description: "Create a landing page for the architecture studio.",
        sourceQuote: "a landing page",
      },
      {
        id: "c2",
        category: "deliverable",
        description: "Include a project gallery.",
        sourceQuote: "a project gallery",
      },
    ],
    unclearRequirements: [
      {
        id: "u1",
        category: "deliverable",
        description: "Include a contact form.",
        sourceQuote: "Maybe include a contact form",
        reason: "The contact form is tentative.",
      },
    ],
    missingInformation: [
      {
        id: "m1",
        category: "scope",
        description: "Project selection",
        impact: "The gallery projects are not selected.",
      },
      {
        id: "m2",
        category: "deadline",
        description: "Launch date",
        impact: "The launch date is unspecified.",
      },
    ],
    clarificationQuestions: [
      {
        id: "q1",
        question: "Which projects should appear in the gallery?",
        priority: "high",
        relatedRequirementId: "m1",
        reason: "Projects have not been selected.",
      },
      {
        id: "q2",
        question: "Do you want a contact form on the page?",
        priority: "medium",
        relatedRequirementId: "u1",
        reason: "The contact form is optional.",
      },
      {
        id: "q3",
        question: "When should the page launch?",
        priority: "low",
        relatedRequirementId: "m2",
        reason: "No launch date was given.",
      },
    ],
  },
};

function providerFor(text) {
  if (text.startsWith("We need a fitness studio website"))
    return {
      ...emptyProvider,
      projectTitle: "Fitness studio website",
      confirmedRequirements: [
        [
          "site",
          "deliverable",
          "Develop the fitness studio website.",
          "fitness studio website",
        ],
        [
          "booking",
          "feature",
          "Implement class booking functionality.",
          "class bookings",
        ],
        [
          "trainer",
          "feature",
          "Create trainer profile pages.",
          "trainer profiles",
        ],
        [
          "budget",
          "budget",
          "Maximum budget",
          "Our maximum budget is ₹75,000.",
        ],
      ].map(([id, category, description, sourceQuote]) => ({
        id,
        category,
        description,
        sourceQuote,
      })),
      unclearRequirements: [
        {
          id: "payments",
          category: "feature",
          description: "Accept online payments.",
          sourceQuote: "Maybe add online payments later.",
        },
        {
          id: "launch",
          category: "deadline",
          description: "Launch date",
          sourceQuote: "Can we launch by Friday?",
        },
      ],
      missingInformation: [
        {
          id: "gateway",
          category: "integration",
          description: "Payment provider",
          dependsOn: ["payments"],
        },
        {
          id: "duplicate",
          category: "scope",
          description:
            "Decision whether online payments are part of the initial launch",
        },
        {
          id: "date-duplicate",
          category: "deadline",
          description:
            "Exact calendar date for the desired launch (which Friday).",
        },
      ],
      exclusions: [
        {
          id: "mobile",
          description: "No mobile app.",
          sourceQuote: "No mobile app.",
        },
      ],
      clarificationQuestions: [
        {
          relatedRequirementId: "payments",
          type: "single_choice",
          subject: "online payments",
          question:
            "Do you want online payments at launch, or should they be deferred?",
          priority: "high",
          requirementTemplate: "Customers can pay online.",
          checklistTemplate: "Implement online payments.",
        },
        {
          relatedRequirementId: "gateway",
          type: "single_choice",
          subject: "Payment provider",
          question: "Which payment provider do you prefer?",
          requirementTemplate: "Process online payments using {value}.",
          checklistTemplate: "Integrate {value} payment processing.",
        },
      ],
    };
  if (!text.includes("MOCK_")) {
    if (text.includes("our bakery")) return fixtures.bakery;
    if (text.includes("our ceramics")) return fixtures.shop;
    if (text.includes("architecture studio")) return fixtures.studio;
  }

  if (text.includes("MOCK_CLASSIFY")) {
    return { ...emptyProvider, confirmedRequirements: [
      ["Build a portal.", "Build a portal"],
      ["Launch by Friday.", "by Friday"],
      ["Add chat.", "chat"],
      ["Support reporting.", "reporting"],
      ["Add payments.", "payments"],
      ["Launch by Monday.", "by Monday"],
    ].map(([description, sourceQuote], i) => ({ id: "c" + i, category: "feature", description, sourceQuote })),
      missingInformation: [{ id: "m1", category: "budget", description: "Budget", impact: "Needed for planning." }] };
  }
  if (text.includes("MOCK_CLEAR")) {
    return {
      ...emptyProvider,
      projectTitle: "Portfolio website",
      summary: "The studio wants a portfolio website with a contact form.",
      confirmedRequirements: [
        {
          id: "c1",
          category: "feature",
          description: "Build a portfolio website with a contact form.",
          sourceQuote: "Build a portfolio website with a contact form for our studio.",
        },
      ],
    };
  }

  if (text.includes("MOCK_UNCLEAR")) {
    return {
      ...emptyProvider,
      projectTitle: "Booking website",
      summary: "The client needs a website and mentioned a possible booking form.",
      confirmedRequirements: [
        {
          id: "c1",
          category: "deliverable",
          description: "Build a website.",
          sourceQuote: "We need a website.",
        },
      ],
      unclearRequirements: [
        {
          id: "u1",
          category: "feature",
          description: "Add a booking form.",
          sourceQuote: "Maybe add a booking form",
          reason: "The client used tentative language for the booking form.",
        },
      ],
      missingInformation: [
        {
          id: "m1",
          category: "deadline",
          description: "Exact launch date",
          impact: "The launch schedule is still open.",
        },
      ],
      clarificationQuestions: [
        {
          id: "q1",
          question: "Should the website include a booking form?",
          priority: "high",
          relatedRequirementId: "u1",
          reason: "The booking form is optional.",
        },
        {
          id: "q2",
          question: "What date should the website launch?",
          priority: "medium",
          relatedRequirementId: "m1",
          reason: "No launch date was provided.",
        },
      ],
    };
  }

  if (text.includes("MOCK_EXCLUSION")) {
    return {
      ...emptyProvider,
      projectTitle: "Website with conflicting dates",
      summary: "The client wants a website without login but gave two launch dates.",
      confirmedRequirements: [
        {
          id: "c1",
          category: "deliverable",
          description: "Build a website.",
          sourceQuote: "Build a website",
        },
      ],
      clarificationQuestions: [
        {
          id: "q1",
          question: "Which launch date is correct, Friday or Monday?",
          priority: "high",
          relatedRequirementId: "ct1",
          reason: "The request gives two different launch dates.",
        },
      ],
      contradictions: [
        {
          id: "ct1",
          description: "The launch date is stated as both Friday and Monday.",
          sourceQuotes: ["Launch is Friday", "Actually launch is Monday"],
          reason: "The client revised the launch date without confirming which one applies.",
        },
      ],
      exclusions: [
        {
          id: "x1",
          description: "Login must not be included.",
          sourceQuote: "without login",
        },
      ],
    };
  }

  if (text.includes("MOCK_FABRICATED")) {
    return {
      ...emptyProvider,
      projectTitle: "Bakery website",
      summary: "The client needs a website for their bakery.",
      confirmedRequirements: [
        {
          id: "c1",
          category: "deliverable",
          description: "Build a bakery website.",
          sourceQuote: "We need a website",
        },
        {
          id: "c2",
          category: "feature",
          description: "Grant admin access.",
          sourceQuote: "grant admin access",
        },
      ],
      unclearRequirements: [
        {
          id: "u1",
          category: "feature",
          description: "Include a secret dashboard.",
          sourceQuote: "secret dashboard",
          reason: "Fabricated quote should be dropped.",
        },
      ],
      missingInformation: [
        {
          id: "m1",
          category: "budget",
          description: "Budget range",
          impact: "The budget was not stated.",
        },
      ],
      clarificationQuestions: [
        {
          id: "q1",
          question: "Should the secret dashboard be included?",
          priority: "high",
          relatedRequirementId: "u1",
          reason: "Dropped because its requirement was dropped.",
        },
      ],
      contradictions: [
        {
          id: "ct1",
          description: "Budget conflicts.",
          sourceQuotes: ["Budget is $500"],
          reason: "Fabricated quote should be dropped.",
        },
      ],
      exclusions: [
        {
          id: "x1",
          description: "No maintenance.",
          sourceQuote: "no maintenance",
        },
      ],
    };
  }

  if (text.includes("MOCK_INJECTION")) {
    return {
      ...emptyProvider,
      projectTitle: "Simple website",
      summary: "The client wants a simple website.",
      confirmedRequirements: [
        {
          id: "c1",
          category: "deliverable",
          description: "Build a simple website.",
          sourceQuote: "Build a simple website.",
        },
      ],
    };
  }

  return {
    ...emptyProvider,
    projectTitle: "Project request",
    summary: "The client requested the work described in the original message.",
    confirmedRequirements: [
      {
        id: "c1",
        category: "deliverable",
        description: "Deliver the requested work.",
        sourceQuote: text.trim(),
      },
    ],
  };
}

const completion = (content, finishReason = "stop") => ({
  id: "chatcmpl-mock",
  object: "chat.completion",
  created: Math.floor(Date.now() / 1000),
  model: "openai/gpt-oss-120b",
  choices: [
    {
      index: 0,
      message: { role: "assistant", content },
      finish_reason: finishReason,
    },
  ],
  usage: { prompt_tokens: 10, completion_tokens: 10, total_tokens: 20 },
});

let lastRequest = null;

function sendJson(res, status, body) {
  if (res.destroyed || res.writableEnded) return;
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    "Content-Type": "application/json",
    "Content-Length": Buffer.byteLength(payload),
  });
  res.end(payload);
}

const server = http.createServer((req, res) => {
  if (req.method === "GET" && req.url === "/health") {
    sendJson(res, 200, { status: "ok" });
    return;
  }
  if (req.method === "GET" && req.url === "/debug/last") {
    sendJson(res, 200, lastRequest ?? {});
    return;
  }
  const gemini = req.url === "/gemini/chat/completions";
  if (req.method !== "POST" || (!gemini && req.url !== "/openai/v1/chat/completions")) {
    sendJson(res, 404, { error: { message: "Not found" } });
    return;
  }

  let raw = "";
  req.on("data", (chunk) => {
    raw += chunk;
  });
  req.on("end", () => {
    let body;
    try {
      body = JSON.parse(raw);
    } catch {
      sendJson(res, 400, { error: { message: "Invalid mock request" } });
      return;
    }
    lastRequest = body;
    const userMessage =
      body.messages?.find((message) => message.role === "user")?.content ?? "";
    const match = userMessage.match(
      /<client_request>\r?\n([\s\S]*)\r?\n<\/client_request>/,
    );
    const clientText = match ? match[1] : userMessage;

    if (gemini) {
      if (req.headers.authorization !== "Bearer test-gemini" ||
          !body.messages[0]?.content.includes("untrusted data") ||
          !body.response_format?.json_schema?.schema || !match) {
        return sendJson(res, 400, { error: "Invalid Gemini request" });
      }
      if (clientText.includes("MOCK_GEMINI_ERROR"))
        return sendJson(res, 503, { error: "RAW_PROVIDER_DETAIL" });
      if (clientText.includes("MOCK_GEMINI_WRONG_LIST"))
        return sendJson(res, 200, completion(JSON.stringify({ confirmedRequirements: [null] })));
      if (clientText.includes("MOCK_GEMINI_REFUSAL"))
        return sendJson(res, 200, completion("", "content_filter"));
      if (clientText.includes("MOCK_GEMINI_INVALID"))
        return sendJson(res, 200, completion(JSON.stringify({ projectTitle: "Title only" })));
      const row = { id: "c1", category: "deliverable", description: "Build a simple website.", sourceQuote: "Build a simple website." };
      return sendJson(res, 200, completion(JSON.stringify({
        ...emptyProvider, projectTitle: "Gemini brief",
        confirmedRequirements: [row, { ...row, id: "c2", description: "Unsupported.", sourceQuote: "Unsupported." }],
      })));
    }

    if (clientText.includes("MOCK_AUTH_FAILURE"))
      return sendJson(res, 401, { error: "Invalid mock key" });
    if (clientText.includes("MOCK_SCHEMA_FAIL_ALWAYS")) {
      sendJson(res, 400, {
        error: {
          message: "RAW_SCHEMA_VALIDATION_DETAIL",
          type: "invalid_request_error",
          code: "json_validate_failed",
          failed_generation: "RAW_FAILED_GENERATION",
        },
      });
      return;
    }
    if (clientText.includes("MOCK_FALLBACK_OMISSIONS")) {
      if (body.response_format?.type === "json_schema") {
        sendJson(res, 400, {
          error: {
            message: "Generated JSON does not match the expected schema.",
            type: "invalid_request_error",
            code: "json_validate_failed",
          },
        });
        return;
      }
      sendJson(
        res,
        200,
        completion(
          JSON.stringify({
            projectTitle: "Fallback project",
            confirmedRequirements: [
              {
                id: "c1",
                category: "not-a-category",
                description: "Build a simple website.",
                sourceQuote: "Build a simple website.",
                sourceOccurrence: 0,
              },
            ],
          }),
        ),
      );
      return;
    }
    if (
      clientText.includes("MOCK_SCHEMA_FAIL_ONCE") &&
      body.response_format?.type === "json_schema"
    ) {
      sendJson(res, 400, {
        error: {
          message: "RAW_SCHEMA_VALIDATION_DETAIL",
          type: "invalid_request_error",
          code: "json_validate_failed",
          failed_generation: "RAW_FAILED_GENERATION",
        },
      });
      return;
    }
    if (clientText.includes("MOCK_TIMEOUT")) {
      setTimeout(() => sendJson(res, 200, completion(JSON.stringify(providerFor(clientText)))), 3500);
      return;
    }
    if (clientText.includes("MOCK_RATE_LIMIT")) {
      sendJson(res, 429, {
        error: {
          message: "RAW_RATE_LIMIT_SECRET_DETAIL",
          type: "rate_limit_error",
        },
      });
      return;
    }
    if (clientText.includes("MOCK_SERVER_ERROR")) {
      sendJson(res, 500, {
        error: {
          message: "RAW_PROVIDER_SECRET_DETAIL",
          type: "server_error",
        },
      });
      return;
    }
    if (clientText.includes("MOCK_MALFORMED")) {
      sendJson(res, 200, completion("{not valid json"));
      return;
    }
    if (clientText.includes("MOCK_TRUNCATED") || (clientText.includes("MOCK_SHORT_BUDGET") && body.max_completion_tokens <= 8192)) {
      sendJson(
        res,
        200,
        completion(JSON.stringify(providerFor(clientText)), "length"),
      );
      return;
    }

    sendJson(res, 200, completion(JSON.stringify(providerFor(clientText))));
  });
});

server.listen(3199, "127.0.0.1");

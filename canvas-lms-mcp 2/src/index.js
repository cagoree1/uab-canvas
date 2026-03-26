/**
 * Canvas LMS — Remote MCP Server
 *
 * Transport : SSE (GET /sse) + message relay (POST /messages)
 * Compatible with Claude / Cowork "Remote MCP" connectors.
 *
 * Environment variables required:
 *   CANVAS_BASE_URL   – e.g. https://yourschool.instructure.com
 *   CANVAS_API_TOKEN  – Canvas personal access token
 *   PORT              – HTTP port (default 3000)
 *   MCP_SECRET        – Optional bearer token to protect the endpoint
 */

import "dotenv/config";
import express from "express";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { SSEServerTransport } from "@modelcontextprotocol/sdk/server/sse.js";
import { z } from "zod";
import { CanvasClient } from "./canvas.js";

// ─── Canvas client (shared across requests) ──────────────────────────────────
const canvas = new CanvasClient(
  process.env.CANVAS_BASE_URL,
  process.env.CANVAS_API_TOKEN
);

// ─── MCP Server ───────────────────────────────────────────────────────────────
const server = new McpServer({
  name: "canvas-lms",
  version: "1.0.0",
});

// ─── Helper: format a date or return "No due date" ───────────────────────────
function fmtDate(d) {
  if (!d) return "No due date";
  return new Date(d).toLocaleString("en-US", {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

// ─── Tool: list_courses ───────────────────────────────────────────────────────
server.tool(
  "list_courses",
  "List all active Canvas courses for the current user, including term and score info.",
  {},
  async () => {
    const courses = await canvas.listCourses();
    if (!courses.length) return { content: [{ type: "text", text: "No active courses found." }] };

    const lines = courses.map((c) => {
      const term = c.term?.name ?? "No term";
      const score = c.enrollments?.[0]?.computed_current_score;
      const scoreStr = score !== undefined ? ` | Grade: ${score}%` : "";
      return `• [${c.id}] ${c.name} (${term})${scoreStr}`;
    });
    return {
      content: [{ type: "text", text: `**Your Courses (${courses.length})**\n\n${lines.join("\n")}` }],
    };
  }
);

// ─── Tool: get_course ─────────────────────────────────────────────────────────
server.tool(
  "get_course",
  "Get detailed information about a specific Canvas course.",
  { course_id: z.string().describe("The Canvas course ID") },
  async ({ course_id }) => {
    const c = await canvas.getCourse(course_id);
    const teachers = (c.teachers ?? []).map((t) => t.display_name).join(", ") || "Unknown";
    const syllabus = c.syllabus_body
      ? c.syllabus_body.replace(/<[^>]*>/g, "").slice(0, 800)
      : "No syllabus available.";
    return {
      content: [
        {
          type: "text",
          text: `**${c.name}**\nID: ${c.id}\nTerm: ${c.term?.name ?? "N/A"}\nTeacher(s): ${teachers}\nCode: ${c.course_code}\n\n**Syllabus (excerpt):**\n${syllabus}`,
        },
      ],
    };
  }
);

// ─── Tool: list_modules ───────────────────────────────────────────────────────
server.tool(
  "list_modules",
  "List all modules and their items for a Canvas course.",
  { course_id: z.string().describe("The Canvas course ID") },
  async ({ course_id }) => {
    const modules = await canvas.listModules(course_id);
    if (!modules.length) return { content: [{ type: "text", text: "No modules found for this course." }] };

    const lines = modules.flatMap((mod) => {
      const header = `\n**${mod.name}** (${mod.items_count ?? 0} items, state: ${mod.state ?? "active"})`;
      const items = (mod.items ?? []).map(
        (item) => `  - [${item.type}] ${item.title}${item.completion_requirement ? " ✓" : ""}`
      );
      return [header, ...items];
    });
    return { content: [{ type: "text", text: lines.join("\n") }] };
  }
);

// ─── Tool: list_assignments ───────────────────────────────────────────────────
server.tool(
  "list_assignments",
  "List all assignments for a Canvas course, sorted by due date.",
  { course_id: z.string().describe("The Canvas course ID") },
  async ({ course_id }) => {
    const assignments = await canvas.listAssignments(course_id);
    if (!assignments.length) return { content: [{ type: "text", text: "No assignments found." }] };

    const lines = assignments.map((a) => {
      const due = fmtDate(a.due_at);
      const pts = a.points_possible !== null ? ` | ${a.points_possible} pts` : "";
      const sub = a.submission?.workflow_state;
      const status = sub ? ` | Submission: ${sub}` : "";
      return `• [${a.id}] ${a.name}\n  Due: ${due}${pts}${status}`;
    });
    return {
      content: [{ type: "text", text: `**Assignments (${assignments.length})**\n\n${lines.join("\n\n")}` }],
    };
  }
);

// ─── Tool: get_assignment ─────────────────────────────────────────────────────
server.tool(
  "get_assignment",
  "Get full details for a specific assignment, including description and rubric.",
  {
    course_id: z.string().describe("The Canvas course ID"),
    assignment_id: z.string().describe("The assignment ID"),
  },
  async ({ course_id, assignment_id }) => {
    const a = await canvas.getAssignment(course_id, assignment_id);
    const desc = a.description
      ? a.description.replace(/<[^>]*>/g, "").slice(0, 1000)
      : "No description.";
    const rubric = (a.rubric ?? [])
      .map((r) => `  • ${r.description} (${r.points} pts)`)
      .join("\n");
    return {
      content: [
        {
          type: "text",
          text: [
            `**${a.name}**`,
            `Due: ${fmtDate(a.due_at)}`,
            `Points: ${a.points_possible ?? "N/A"}`,
            `Submission type: ${(a.submission_types ?? []).join(", ")}`,
            `\n**Description:**\n${desc}`,
            rubric ? `\n**Rubric:**\n${rubric}` : "",
          ]
            .filter(Boolean)
            .join("\n"),
        },
      ],
    };
  }
);

// ─── Tool: get_my_grades ──────────────────────────────────────────────────────
server.tool(
  "get_my_grades",
  "Get the current user's grades and score in a specific course.",
  { course_id: z.string().describe("The Canvas course ID") },
  async ({ course_id }) => {
    const enrollments = await canvas.getMyGrades(course_id);
    if (!enrollments.length) {
      return { content: [{ type: "text", text: "No enrollment or grade data found for this course." }] };
    }
    const e = enrollments[0];
    const g = e.grades ?? {};
    return {
      content: [
        {
          type: "text",
          text: [
            `**Grades for Course ${course_id}**`,
            `Current Score: ${g.current_score ?? "N/A"}%`,
            `Current Grade: ${g.current_grade ?? "N/A"}`,
            `Final Score: ${g.final_score ?? "N/A"}%`,
            `Final Grade: ${g.final_grade ?? "N/A"}`,
          ].join("\n"),
        },
      ],
    };
  }
);

// ─── Tool: list_announcements ─────────────────────────────────────────────────
server.tool(
  "list_announcements",
  "List recent announcements posted in a Canvas course.",
  { course_id: z.string().describe("The Canvas course ID") },
  async ({ course_id }) => {
    const announcements = await canvas.listAnnouncements(course_id);
    if (!announcements.length) {
      return { content: [{ type: "text", text: "No announcements found for this course." }] };
    }
    const lines = announcements.map((a) => {
      const date = fmtDate(a.created_at);
      const body = (a.message ?? "").replace(/<[^>]*>/g, "").slice(0, 300);
      return `**${a.title}** (${date})\n${body}`;
    });
    return {
      content: [{ type: "text", text: lines.join("\n\n---\n\n") }],
    };
  }
);

// ─── Tool: list_discussions ───────────────────────────────────────────────────
server.tool(
  "list_discussions",
  "List discussion topics in a Canvas course.",
  { course_id: z.string().describe("The Canvas course ID") },
  async ({ course_id }) => {
    const discussions = await canvas.listDiscussions(course_id);
    if (!discussions.length) {
      return { content: [{ type: "text", text: "No discussion topics found." }] };
    }
    const lines = discussions.map((d) => {
      return `• [${d.id}] ${d.title} — ${d.discussion_subtype ?? "discussion"} | Replies: ${d.discussion_type === "threaded" ? d.unread_count ?? 0 : "N/A"}`;
    });
    return {
      content: [{ type: "text", text: `**Discussions (${discussions.length})**\n\n${lines.join("\n")}` }],
    };
  }
);

// ─── Tool: get_discussion ─────────────────────────────────────────────────────
server.tool(
  "get_discussion",
  "Read a discussion topic and its replies in a Canvas course.",
  {
    course_id: z.string().describe("The Canvas course ID"),
    topic_id: z.string().describe("The discussion topic ID"),
  },
  async ({ course_id, topic_id }) => {
    const { topic, entries } = await canvas.getDiscussion(course_id, topic_id);
    const topicBody = (topic.message ?? "").replace(/<[^>]*>/g, "").slice(0, 800);
    const replyLines = (entries ?? []).slice(0, 20).map((e) => {
      const msg = (e.message ?? "").replace(/<[^>]*>/g, "").slice(0, 200);
      return `  [${e.user_name ?? "Unknown"}]: ${msg}`;
    });
    return {
      content: [
        {
          type: "text",
          text: [
            `**${topic.title}**`,
            `Posted: ${fmtDate(topic.created_at)}`,
            `\n${topicBody}`,
            replyLines.length ? `\n**Replies (${entries.length}):**\n${replyLines.join("\n")}` : "\nNo replies yet.",
          ].join("\n"),
        },
      ],
    };
  }
);

// ─── Tool: get_upcoming_due_dates ─────────────────────────────────────────────
server.tool(
  "get_upcoming_due_dates",
  "Get a list of upcoming assignment due dates and events across all courses.",
  {},
  async () => {
    const [events, todos] = await Promise.all([
      canvas.getUpcomingEvents().catch(() => []),
      canvas.getTodoItems().catch(() => []),
    ]);

    const eventLines = events.slice(0, 20).map((e) => {
      const due = fmtDate(e.end_at ?? e.start_at);
      const course = e.context_name ?? "Unknown course";
      return `• ${e.title} — ${course} | Due: ${due}`;
    });

    const todoLines = todos.slice(0, 20).map((t) => {
      const due = fmtDate(t.assignment?.due_at);
      const course = t.context_name ?? "Unknown course";
      return `• ${t.assignment?.name ?? t.type} — ${course} | Due: ${due}`;
    });

    const sections = [];
    if (eventLines.length) sections.push(`**Upcoming Events:**\n${eventLines.join("\n")}`);
    if (todoLines.length) sections.push(`**To-Do Items:**\n${todoLines.join("\n")}`);
    if (!sections.length) return { content: [{ type: "text", text: "Nothing upcoming — you're all caught up!" }] };

    return { content: [{ type: "text", text: sections.join("\n\n") }] };
  }
);

// ─── Express + SSE transport ──────────────────────────────────────────────────
const app = express();
app.use(express.json());

// Optional: protect the MCP endpoint with a bearer token
function authMiddleware(req, res, next) {
  const secret = process.env.MCP_SECRET;
  if (!secret) return next();
  const auth = req.headers.authorization ?? "";
  if (auth === `Bearer ${secret}`) return next();
  res.status(401).json({ error: "Unauthorized" });
}

// Keep track of active SSE transports by session
const transports = {};

// Health check
app.get("/health", (_req, res) => res.json({ status: "ok", server: "canvas-lms-mcp" }));

// SSE endpoint — client opens a persistent connection here
app.get("/sse", authMiddleware, async (req, res) => {
  const transport = new SSEServerTransport("/messages", res);
  transports[transport.sessionId] = transport;
  res.on("close", () => {
    delete transports[transport.sessionId];
  });
  await server.connect(transport);
});

// Message relay endpoint — client POSTs messages here
app.post("/messages", authMiddleware, async (req, res) => {
  const sessionId = req.query.sessionId;
  const transport = transports[sessionId];
  if (!transport) {
    return res.status(404).json({ error: `Session ${sessionId} not found` });
  }
  await transport.handlePostMessage(req, res);
});

// ─── Start ────────────────────────────────────────────────────────────────────
const PORT = parseInt(process.env.PORT ?? "3000", 10);
app.listen(PORT, () => {
  console.log(`Canvas LMS MCP server running on port ${PORT}`);
  console.log(`  SSE endpoint : http://localhost:${PORT}/sse`);
  console.log(`  Health check : http://localhost:${PORT}/health`);
  console.log(`  Auth         : ${process.env.MCP_SECRET ? "enabled" : "disabled (set MCP_SECRET to enable)"}`);
});

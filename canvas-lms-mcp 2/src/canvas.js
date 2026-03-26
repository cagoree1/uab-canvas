/**
 * Canvas LMS API Client
 * Wraps the Canvas REST API v1 with clean async methods.
 */

export class CanvasClient {
  constructor(baseUrl, apiToken) {
    if (!baseUrl) throw new Error("CANVAS_BASE_URL is required");
    if (!apiToken) throw new Error("CANVAS_API_TOKEN is required");
    this.apiBase = baseUrl.replace(/\/$/, "") + "/api/v1";
    this.apiToken = apiToken;
  }

  // ─── Core request helper ────────────────────────────────────────────────────

  async request(endpoint, params = {}) {
    const url = new URL(`${this.apiBase}${endpoint}`);
    url.searchParams.set("per_page", "50");
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== null) url.searchParams.set(k, String(v));
    }

    const res = await fetch(url.toString(), {
      headers: {
        Authorization: `Bearer ${this.apiToken}`,
        Accept: "application/json",
      },
    });

    if (!res.ok) {
      const text = await res.text().catch(() => "");
      throw new Error(`Canvas API ${res.status} on ${endpoint}: ${text}`);
    }

    return res.json();
  }

  // ─── Courses ────────────────────────────────────────────────────────────────

  /** List all active courses for the current user. */
  async listCourses() {
    return this.request("/courses", {
      enrollment_state: "active",
      include: "term,total_scores,course_image",
    });
  }

  /** Get details of a single course. */
  async getCourse(courseId) {
    return this.request(`/courses/${courseId}`, {
      include: "syllabus_body,term,total_scores,teachers",
    });
  }

  // ─── Modules ────────────────────────────────────────────────────────────────

  /** List modules (and their items) for a course. */
  async listModules(courseId) {
    return this.request(`/courses/${courseId}/modules`, {
      include: "items,content_details",
    });
  }

  // ─── Assignments ────────────────────────────────────────────────────────────

  /** List all assignments for a course, sorted by due date. */
  async listAssignments(courseId) {
    return this.request(`/courses/${courseId}/assignments`, {
      include: "submission,score_statistics",
      order_by: "due_at",
    });
  }

  /** Get a specific assignment. */
  async getAssignment(courseId, assignmentId) {
    return this.request(
      `/courses/${courseId}/assignments/${assignmentId}`,
      { include: "submission,score_statistics,rubric" }
    );
  }

  // ─── Grades ─────────────────────────────────────────────────────────────────

  /** Get the current user's grades in a course. */
  async getMyGrades(courseId) {
    return this.request(`/courses/${courseId}/enrollments`, {
      user_id: "self",
      include: "grades,current_points",
    });
  }

  /** List all student grades (instructor view). */
  async listAllGrades(courseId) {
    return this.request(`/courses/${courseId}/enrollments`, {
      type: "StudentEnrollment",
      include: "grades",
    });
  }

  // ─── Announcements ──────────────────────────────────────────────────────────

  /** List announcements for a course. */
  async listAnnouncements(courseId) {
    return this.request(`/courses/${courseId}/discussion_topics`, {
      only_announcements: "true",
      order_by: "created_at",
    });
  }

  // ─── Discussions ─────────────────────────────────────────────────────────────

  /** List discussion topics for a course. */
  async listDiscussions(courseId) {
    return this.request(`/courses/${courseId}/discussion_topics`);
  }

  /** Get a single discussion topic with its entries. */
  async getDiscussion(courseId, topicId) {
    const [topic, entries] = await Promise.all([
      this.request(`/courses/${courseId}/discussion_topics/${topicId}`),
      this.request(
        `/courses/${courseId}/discussion_topics/${topicId}/entries`
      ),
    ]);
    return { topic, entries };
  }

  // ─── Due Dates / Upcoming ────────────────────────────────────────────────────

  /** Get upcoming events and due dates for the current user. */
  async getUpcomingEvents() {
    return this.request("/users/self/upcoming_events");
  }

  /** Get the user's to-do list (unsubmitted assignments, ungraded quizzes, etc.). */
  async getTodoItems() {
    return this.request("/users/self/todo");
  }
}

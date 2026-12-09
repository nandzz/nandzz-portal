import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AuthForm } from "./AuthForm";

const mockPush = vi.fn();
const mockRefresh = vi.fn();
const mockSignUp = vi.fn();
const mockSignIn = vi.fn();
const mockClaim = vi.fn();

const mockSearchParams = { get: vi.fn().mockReturnValue(null) };
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockPush, refresh: mockRefresh }),
  useSearchParams: () => mockSearchParams,
}));

vi.mock("../auth", () => ({
  signUpWithEmail: (...args: unknown[]) => mockSignUp(...args),
  signInWithPassword: (...args: unknown[]) => mockSignIn(...args),
  signInWithGoogle: vi.fn().mockResolvedValue({ error: null }),
}));

vi.mock("../actions/claim-signup-profile", () => ({
  claimSignupProfile: (...args: unknown[]) => mockClaim(...args),
}));

const mockCheck = vi.fn();
vi.mock("../actions/check-username", () => ({
  checkUsernameAvailability: (...args: unknown[]) => mockCheck(...args),
}));

const mockBecomeBusiness = vi.fn();
vi.mock("@/features/profile/actions/become-business", () => ({
  becomeBusiness: (...args: unknown[]) => mockBecomeBusiness(...args),
}));

// A fresh signup lands on its profile via a full-page navigation
// (window.location.assign); stub it so we can assert on it in jsdom.
const originalLocation = window.location;
beforeEach(() => {
  Object.defineProperty(window, "location", {
    configurable: true,
    writable: true,
    value: { assign: vi.fn(), origin: "http://localhost", href: "http://localhost/" },
  });
});
afterEach(() => {
  Object.defineProperty(window, "location", {
    configurable: true,
    writable: true,
    value: originalLocation,
  });
});

beforeEach(() => {
  vi.clearAllMocks();
  // Signup is two-step: create the account (session immediate), then choose a
  // username. Default the account creation to success with a live session so the
  // form advances to the username ("setup") step.
  mockSignUp.mockResolvedValue({ error: null, hasSession: true });
  mockSignIn.mockResolvedValue({ error: null });
  mockClaim.mockResolvedValue({ ok: true });
  mockCheck.mockResolvedValue("available");
  mockBecomeBusiness.mockResolvedValue({ ok: true });
});

// Enter signup mode and create the account (email + password), landing on the
// username ("setup") step.
async function reachUsernameStep(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole("button", { name: "Sign up" }));
  await user.type(screen.getByLabelText(/email/i), "john@example.com");
  await user.type(screen.getByLabelText("Password"), "password123");
  await user.type(screen.getByLabelText(/confirm password/i), "password123");
  await user.click(screen.getAllByRole("button", { name: "Sign up" })[0]);
  // The setup step's heading confirms we advanced past account creation.
  await screen.findByText("One last step");
}

describe("AuthForm", () => {
  describe("initial state (login mode)", () => {
    it("renders in login mode by default", () => {
      render(<AuthForm />);
      expect(screen.getByText("Welcome back")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Log in" })).toBeInTheDocument();
    });

    it("does not show username or display name fields in login mode", () => {
      render(<AuthForm />);
      expect(screen.queryByLabelText(/username/i)).not.toBeInTheDocument();
      expect(screen.queryByLabelText(/display name/i)).not.toBeInTheDocument();
    });

    it("shows email and password fields", () => {
      render(<AuthForm />);
      expect(screen.getByLabelText(/email/i)).toBeInTheDocument();
      expect(screen.getByLabelText(/^password$/i)).toBeInTheDocument();
    });
  });

  describe("mode switching", () => {
    it("switches to signup mode when Sign up link is clicked", async () => {
      const user = userEvent.setup();
      render(<AuthForm />);

      await user.click(screen.getByRole("button", { name: "Sign up" }));

      expect(screen.getByText("Create your account")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Sign up" })).toBeInTheDocument();
    });

    it("collects only email + password in the signup step (username comes next)", async () => {
      const user = userEvent.setup();
      render(<AuthForm />);

      await user.click(screen.getByRole("button", { name: "Sign up" }));

      expect(screen.queryByLabelText(/username/i)).not.toBeInTheDocument();
      expect(screen.queryByLabelText(/display name/i)).not.toBeInTheDocument();
      expect(screen.getByLabelText(/email/i)).toBeInTheDocument();
      expect(screen.getByLabelText("Password")).toBeInTheDocument();
      expect(screen.getByLabelText(/confirm password/i)).toBeInTheDocument();
    });

    it("clears the error message when switching modes", async () => {
      mockSignUp.mockResolvedValue({ error: { message: "Email already in use" }, hasSession: false });
      const user = userEvent.setup();
      render(<AuthForm />);
      await user.click(screen.getByRole("button", { name: "Sign up" }));

      await user.type(screen.getByLabelText(/email/i), "taken@example.com");
      await user.type(screen.getByLabelText("Password"), "password123");
      await user.type(screen.getByLabelText(/confirm password/i), "password123");
      await user.click(screen.getAllByRole("button", { name: "Sign up" })[0]);
      // Raw Supabase messages are mapped to localized copy, never shown verbatim.
      expect(
        await screen.findByText("An account with this email already exists.")
      ).toBeInTheDocument();

      // Switch back to login — error should clear
      await user.click(screen.getByRole("button", { name: "Log in" }));
      expect(
        screen.queryByText("An account with this email already exists.")
      ).not.toBeInTheDocument();
    });
  });

  describe("signup step (account creation)", () => {
    it("creates the account with email and password, then shows the username step", async () => {
      const user = userEvent.setup();
      render(<AuthForm />);
      await reachUsernameStep(user);

      expect(mockSignUp).toHaveBeenCalledWith(
        expect.objectContaining({
          email: "john@example.com",
          password: "password123",
          emailRedirectTo: expect.stringContaining("/auth/callback"),
        })
      );
      // Home signup asks "Do you have a business?" first.
      expect(screen.getByRole("radio", { name: /^No/ })).toBeInTheDocument();
      expect(screen.getByRole("radio", { name: /^Yes/ })).toBeInTheDocument();
    });

    it("shows a server error and stays on the signup step when creation fails", async () => {
      mockSignUp.mockResolvedValue({ error: { message: "Signup failed" }, hasSession: false });
      const user = userEvent.setup();
      render(<AuthForm />);
      await user.click(screen.getByRole("button", { name: "Sign up" }));

      await user.type(screen.getByLabelText(/email/i), "john@example.com");
      await user.type(screen.getByLabelText("Password"), "password123");
      await user.type(screen.getByLabelText(/confirm password/i), "password123");
      await user.click(screen.getAllByRole("button", { name: "Sign up" })[0]);

      // An unrecognized raw message maps to the generic localized error.
      expect(
        await screen.findByText("Something went wrong. Please try again.")
      ).toBeInTheDocument();
      expect(screen.queryByText("One last step")).not.toBeInTheDocument();
    });

    it("shows the check-your-email panel when confirmation is required (no session)", async () => {
      mockSignUp.mockResolvedValue({ error: null, hasSession: false });
      const user = userEvent.setup();
      render(<AuthForm />);
      await user.click(screen.getByRole("button", { name: "Sign up" }));

      await user.type(screen.getByLabelText(/email/i), "john@example.com");
      await user.type(screen.getByLabelText("Password"), "password123");
      await user.type(screen.getByLabelText(/confirm password/i), "password123");
      await user.click(screen.getAllByRole("button", { name: "Sign up" })[0]);

      expect(await screen.findByText("Check your email")).toBeInTheDocument();
      // The account was created; we did not advance to the username step.
      expect(screen.queryByText("One last step")).not.toBeInTheDocument();
    });

    it("blocks signup and shows an error when the two passwords differ", async () => {
      const user = userEvent.setup();
      render(<AuthForm />);
      await user.click(screen.getByRole("button", { name: "Sign up" }));

      await user.type(screen.getByLabelText(/email/i), "john@example.com");
      await user.type(screen.getByLabelText("Password"), "password123");
      await user.type(screen.getByLabelText(/confirm password/i), "different99");
      await user.click(screen.getAllByRole("button", { name: "Sign up" })[0]);

      expect(await screen.findByText("Passwords do not match")).toBeInTheDocument();
      expect(mockSignUp).not.toHaveBeenCalled();
    });
  });

  describe("profile step (setup)", () => {
    const pickClient = (user: ReturnType<typeof userEvent.setup>) =>
      user.click(screen.getByRole("radio", { name: /^No/ }));
    const submit = (user: ReturnType<typeof userEvent.setup>) =>
      user.click(screen.getByRole("button", { name: /Create my/i }));

    it("asks whether they have a business before anything else", async () => {
      const user = userEvent.setup();
      render(<AuthForm />);
      await reachUsernameStep(user);

      // Only the question: no fields and no "Create my account" that would
      // read as a default "No".
      expect(screen.queryByLabelText("Your name")).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /Create my/i })).not.toBeInTheDocument();
    });

    const openLinkEditor = (user: ReturnType<typeof userEvent.setup>) =>
      user.click(screen.getByRole("button", { name: "Change" }));

    it("suggests the link from the name, shows it as a preview, and claims it", async () => {
      const user = userEvent.setup();
      render(<AuthForm />);
      await reachUsernameStep(user);
      await pickClient(user);

      await user.type(screen.getByLabelText("Your name"), "María Rossi");
      // The link is a preview line, not a second field to fill in.
      expect(screen.getByText("nandzz.com/maria-rossi")).toBeInTheDocument();
      expect(screen.queryByLabelText("Your link")).not.toBeInTheDocument();
      await submit(user);

      await waitFor(() =>
        expect(mockClaim).toHaveBeenCalledWith({ username: "maria-rossi", displayName: "María Rossi" })
      );
      await waitFor(() => expect(window.location.assign).toHaveBeenCalledWith("/maria-rossi"));
      expect(mockBecomeBusiness).not.toHaveBeenCalled();
    });

    it("opens the link as a field on Change and cleans it as it is typed", async () => {
      const user = userEvent.setup();
      render(<AuthForm />);
      await reachUsernameStep(user);
      await pickClient(user);

      await user.type(screen.getByLabelText("Your name"), "John");
      await openLinkEditor(user);
      const link = screen.getByLabelText("Your link");
      await user.clear(link);
      await user.type(link, "Hello World!");
      expect(link).toHaveValue("hello-world");
    });

    it("picks a free variant when the suggested link is taken", async () => {
      mockCheck.mockImplementation(async (u: string) => (u === "john-doe" ? "taken" : "available"));
      const user = userEvent.setup();
      render(<AuthForm />);
      await reachUsernameStep(user);
      await pickClient(user);

      await user.type(screen.getByLabelText("Your name"), "John Doe");
      expect(await screen.findByText("nandzz.com/john-doe-2")).toBeInTheDocument();
    });

    it("puts each error under its own field", async () => {
      const user = userEvent.setup();
      render(<AuthForm />);
      await reachUsernameStep(user);
      await pickClient(user);

      await submit(user);

      expect(screen.getByLabelText("Your name")).toHaveAttribute("aria-invalid", "true");
      expect(screen.getByLabelText("Your name")).toHaveAccessibleDescription("Please enter a name.");
      // An empty link can't be submitted either: it opens as a field with its own error.
      expect(screen.getByLabelText("Your link")).toHaveAttribute("aria-invalid", "true");
      expect(screen.getByLabelText("Your link")).toHaveAccessibleDescription(/Use 2.30 characters/);
      expect(mockClaim).not.toHaveBeenCalled();
    });

    it("flags a reserved link", async () => {
      const user = userEvent.setup();
      render(<AuthForm />);
      await reachUsernameStep(user);
      await pickClient(user);

      await user.type(screen.getByLabelText("Your name"), "Dashboard");
      expect(await screen.findByText(/reserved/i)).toBeInTheDocument();
      expect(screen.getByLabelText("Your link")).toHaveAttribute("aria-invalid", "true");
    });

    it("shows a taken link under the link field once they typed it", async () => {
      mockCheck.mockResolvedValue("taken");
      const user = userEvent.setup();
      render(<AuthForm />);
      await reachUsernameStep(user);
      await pickClient(user);

      await user.type(screen.getByLabelText("Your name"), "John");
      await openLinkEditor(user);
      const link = screen.getByLabelText("Your link");
      await user.clear(link);
      await user.type(link, "johndoe");
      expect(await screen.findByText(/already taken/i)).toBeInTheDocument();
      expect(link).toHaveAttribute("aria-invalid", "true");
    });

    it("maps a too-long display name from the server to the name field", async () => {
      mockClaim.mockResolvedValue({ ok: false, error: "INVALID_DISPLAY_NAME" });
      const user = userEvent.setup();
      render(<AuthForm />);
      await reachUsernameStep(user);
      await pickClient(user);

      await user.type(screen.getByLabelText("Your name"), "John Doe");
      await submit(user);
      await waitFor(() =>
        expect(screen.getByLabelText("Your name")).toHaveAccessibleDescription(
          "Keep it under 50 characters."
        )
      );
      expect(screen.queryByLabelText("Your link")).not.toBeInTheDocument();
    });

    it("asks a business for its category and address", async () => {
      const user = userEvent.setup();
      render(<AuthForm />);
      await reachUsernameStep(user);
      await user.click(screen.getByRole("radio", { name: /^Yes/ }));

      expect(screen.getByLabelText("Business name")).toBeInTheDocument();
      await user.type(screen.getByLabelText("Business name"), "Salone Bella");
      await user.click(screen.getByRole("button", { name: "Create my business page" }));

      expect(await screen.findByText("Pick a category.")).toBeInTheDocument();
      expect(screen.getByText("Pick your address from the suggestions.")).toBeInTheDocument();
      expect(mockClaim).not.toHaveBeenCalled();
    });

    it("skips the client/business choice inside an embedded flow (booking)", async () => {
      const onSuccess = vi.fn();
      const user = userEvent.setup();
      render(<AuthForm variant="embedded" defaultMode="setup" onSuccess={onSuccess} initialDisplayName="John Doe" />);

      expect(screen.queryByRole("radio", { name: /^No/ })).not.toBeInTheDocument();
      expect(screen.getByText("nandzz.com/john-doe")).toBeInTheDocument();
      await submit(user);
      await waitFor(() =>
        expect(onSuccess).toHaveBeenCalledWith(
          expect.objectContaining({ mode: "signup", displayName: "John Doe" })
        )
      );
    });
  });

  describe("login submission", () => {
    it("calls signInWithPassword with email and password", async () => {
      const user = userEvent.setup();
      render(<AuthForm />);

      await user.type(screen.getByLabelText(/email/i), "user@example.com");
      await user.type(screen.getByLabelText(/^password$/i), "mypassword");
      await user.click(screen.getByRole("button", { name: "Log in" }));

      await waitFor(() =>
        expect(mockSignIn).toHaveBeenCalledWith("user@example.com", "mypassword")
      );
    });

    it("redirects to /dashboard/contents on successful login", async () => {
      const user = userEvent.setup();
      render(<AuthForm />);

      await user.type(screen.getByLabelText(/email/i), "user@example.com");
      await user.type(screen.getByLabelText(/^password$/i), "mypassword");
      await user.click(screen.getByRole("button", { name: "Log in" }));

      await waitFor(() => expect(mockPush).toHaveBeenCalledWith("/dashboard/contents"));
    });

    it("displays a localized error (never the raw message) on failed login", async () => {
      mockSignIn.mockResolvedValue({ error: { message: "Invalid login credentials" } });
      const user = userEvent.setup();
      render(<AuthForm />);

      await user.type(screen.getByLabelText(/email/i), "user@example.com");
      await user.type(screen.getByLabelText(/^password$/i), "wrongpassword");
      await user.click(screen.getByRole("button", { name: "Log in" }));

      expect(
        await screen.findByText("Incorrect email or password.")
      ).toBeInTheDocument();
      // The raw Supabase message must never appear.
      expect(screen.queryByText("Invalid login credentials")).not.toBeInTheDocument();
    });

    it("shows loading state while submitting", async () => {
      // Make signIn hang so we can catch the loading state
      mockSignIn.mockImplementation(() => new Promise(() => {}));
      const user = userEvent.setup();
      render(<AuthForm />);

      await user.type(screen.getByLabelText(/email/i), "user@example.com");
      await user.type(screen.getByLabelText(/^password$/i), "password");
      await user.click(screen.getByRole("button", { name: "Log in" }));

      expect(await screen.findByText("Loading...")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Loading..." })).toBeDisabled();
    });
  });
});

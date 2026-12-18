import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Privacy Policy · imastudio' };

/** Template privacy policy. Review it with a lawyer before a public launch. */
export default function PrivacyPage() {
  return (
    <article>
      <h1>Privacy Policy</h1>
      <p className="updated">Last updated: December 18, 2026</p>

      <p>
        This policy explains what information imastudio (&quot;we&quot;, &quot;us&quot;) collects when you use the imastudio website and studio (the
        &quot;Service&quot;), how we use it and the choices you have.
      </p>

      <h2>Information we collect</h2>
      <ul>
        <li>
          <strong>Account information.</strong> Your email address, and your name if you give it, when you request access or sign in.
        </li>
        <li>
          <strong>Content you create.</strong> Story ideas, world bibles, scripts, edits, feedback, character portraits, generated frames, video
          clips and subtitles.
        </li>
        <li>
          <strong>Usage information.</strong> Run history, generation settings, costs of the steps you approve, and technical logs needed to run
          and debug the Service.
        </li>
        <li>
          <strong>Access requests.</strong> What you tell us about what you want to make when you ask for an invite.
        </li>
      </ul>

      <h2>How we use it</h2>
      <ul>
        <li>To provide the Service: generate your stories, frames and clips, and keep your canon and episode history.</li>
        <li>To sign you in and keep your content private to your account.</li>
        <li>To review access requests and send you your invite and sign-in links.</li>
        <li>To keep the Service secure, prevent abuse and fix problems.</li>
      </ul>
      <p>We do not sell your information and we do not use your content to train AI models.</p>

      <h2>Service providers</h2>
      <p>To generate content and run the Service we share the data each step needs with these providers, who process it on our behalf:</p>
      <ul>
        <li>
          <strong>Anthropic</strong> — the language and vision models that write scripts and check quality.
        </li>
        <li>
          <strong>Higgsfield</strong> — image and video generation, and Soul ID character training.
        </li>
        <li>
          <strong>Supabase</strong> — sign-in, database and file storage.
        </li>
      </ul>
      <p>Each provider handles data under its own terms and privacy policy.</p>

      <h2>Retention</h2>
      <p>
        We keep your account and content while your account is active. When you delete content or ask us to delete your account, we remove it
        from our systems within 30 days, except where we must keep records to meet legal obligations.
      </p>

      <h2>Your rights</h2>
      <p>
        Depending on where you live, you may have the right to access, correct, export or delete your personal information, and to object to
        or restrict how we process it. To use these rights, contact us from the email address on your account.
      </p>

      <h2>Security</h2>
      <p>
        We use encryption in transit, access controls and per-account isolation of content. No system is perfectly secure, but we work to
        protect your information.
      </p>

      <h2>Children</h2>
      <p>The Service is not intended for children under 16, and we do not knowingly collect their information.</p>

      <h2>Changes</h2>
      <p>If we change this policy we will update the date above, and for significant changes we will let you know in the Service or by email.</p>
    </article>
  );
}

import type { Metadata } from "next";
import { Prose } from "@/components/prose";

export const metadata: Metadata = { title: "Privacy" };
export default function Privacy() {
  return (
    <Prose title="Privacy">
      <p>This page describes what the ValidCheck software stores and who can see it. The organiser of each event decides what to ask you and why, so ask them first about how they use your details.</p>
      <h2>If you attend an event</h2>
      <ul>
        <li>We store the name and email you give, and anything else the organiser asks for, such as a phone number, a date of birth or answers to their questions.</li>
        <li>If you agreed to the organiser&rsquo;s terms, we store their wording and when you agreed.</li>
        <li>We store when you checked in and out, and how. When you check in on your own phone, we also store part of your IP address, with the end removed.</li>
        <li>If an event checks your location, your position is compared with the venue and then discarded.</li>
        <li>If you continue with Google, we receive your name, email address and profile picture.</li>
      </ul>
      <h2>Who can see it</h2>
      <ul>
        <li>The organiser and the team members they invite see your details.</li>
        <li>Door staff see your name, photo, ticket type and whether you&rsquo;re inside. They don&rsquo;t see contact details.</li>
        <li>Other guests can&rsquo;t see that you registered. Someone who types your email into the same event&rsquo;s registration form is told it&rsquo;s already registered.</li>
      </ul>
      <h2>How long it&rsquo;s kept</h2>
      <p>The organiser can set a number of days after which guest details are erased. If they have, the registration page says so. Otherwise details stay until you or the organiser erase them.</p>
      <p>To erase your own, open your ticket and choose &ldquo;Give up my place&rdquo;. That removes your details and entry times from the event straight away. The organiser may have exported a copy, so contact them about that too.</p>
      <h2>Cookies</h2>
      <p>We use cookies only to keep you signed in, to remember which event a door phone works for, and to finish Google sign-in. Your browser also remembers your theme and your latest ticket for each event. There are no advertising or analytics cookies.</p>
      <h2>Organisers</h2>
      <p>We store your name, email, a scrambled form of your password, and a log of changes to your events.</p>
    </Prose>
  );
}

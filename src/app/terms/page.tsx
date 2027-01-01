import type { Metadata } from "next";
import { Prose } from "@/components/prose";

export const metadata: Metadata = { title: "Terms" };
export default function Terms() {
  return (
    <Prose title="Terms">
      <p>ValidCheck is open-source software under the MIT licence. It is provided as it is, without a warranty.</p>
      <h2>If you organise events</h2>
      <ul>
        <li>You&rsquo;re responsible for the details you collect. Ask only for what you need, tell people why, and follow the privacy law that applies to you.</li>
        <li>Keep your password and staff links private. Turn off links you no longer need.</li>
        <li>Keep a backup way to check people in. Phones run out of battery, and services have outages.</li>
      </ul>
      <h2>What the checks prove</h2>
      <ul>
        <li>A scanned ticket shows that someone has that ticket. It doesn&rsquo;t prove who they are.</li>
        <li>The location check compares a position reported by a phone. Phones can be made to report a false one, so treat it as a deterrent.</li>
      </ul>
      <h2>Don&rsquo;t</h2>
      <p>Don&rsquo;t register people without their knowledge, try to reach other people&rsquo;s events, or overload the service.</p>
    </Prose>
  );
}

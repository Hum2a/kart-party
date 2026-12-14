import { LinkButton } from "../ui/primitives";

const faqs: [string, string][] = [
  [
    "How do I race friends?",
    "Choose Race friends, create a room, and share the four-letter code. Everyone joins on their own phone or laptop — no account needed.",
  ],
  [
    "How do I drift?",
    "Hold Drift while steering through a bend. Keep holding to charge the gauge, then release for a boost. Steering into the bend charges faster.",
  ],
  [
    "What is a rocket start?",
    "Press accelerate just as GO lands. Perfect timing gives a bigger boost than holding it early.",
  ],
  [
    "What do the items do?",
    "Turbo and Treats boost, Bubble shield blocks one hit, Oil slick slows whoever crosses it, Tennis ball and Bomb are thrown/dropped, Homing bolt targets a racer ahead, Magnet pulls item boxes closer, and Gust clears your slow and shoves rivals behind you.",
  ],
  [
    "Can I play offline?",
    "Practice, time trials and driving school work offline once the game has loaded. Online rooms need a connection.",
  ],
  [
    "Where is my data stored?",
    "Names, settings, best times and ghosts stay on your device. Rooms only keep what a race needs while it runs. The Privacy page (linked from the home page footer) says exactly what is stored and how to clear it.",
  ],
  [
    "The controls feel wrong. Help?",
    "Settings has steering response, touch layout, key remapping, assists, HUD size and accessibility options. Driving school teaches the basics in short exercises.",
  ],
];

export function HelpPage() {
  return (
    <main className="mx-auto grid max-w-3xl gap-6 px-4 pb-16 pt-8">
      <header className="grid gap-3">
        <LinkButton
          to="/"
          variant="secondary"
          className="min-h-10 justify-self-start px-3 text-base"
        >
          ← Home
        </LinkButton>
        <h1 className="wordmark text-4xl sm:text-5xl">Help</h1>
        <p className="text-muted">Quick answers for racers.</p>
      </header>
      {faqs.map(([question, answer]) => (
        <section key={question} className="panel grid gap-2 p-5">
          <h2 className="text-xl font-bold">{question}</h2>
          <p className="text-muted">{answer}</p>
        </section>
      ))}
    </main>
  );
}

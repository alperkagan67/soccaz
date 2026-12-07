/** Text mit **Hervorhebung**: die Teile zwischen zwei `**` werden fett gesetzt (für übersetzte Sätze mit einem betonten Wort). */
export function RichText({ text }: { text: string }) {
  return (
    <>
      {text.split("**").map((teil, i) => (i % 2 === 1 ? <strong key={i} className="text-ink">{teil}</strong> : teil))}
    </>
  );
}

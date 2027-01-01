/** Splits text into the word pieces the model knows (BERT uncased rules). */
export function wordpiece(text: string, vocab: Map<string, number>): number[] {
  const words = text.toLowerCase().normalize("NFD").replace(/\p{Mn}/gu, "").match(/[\p{L}\p{N}]+|[^\s\p{L}\p{N}]/gu) ?? [];
  const ids: number[] = [];
  for (const word of words) {
    const pieces: number[] = [];
    for (let start = 0; start < word.length; ) {
      let end = word.length, id: number | undefined;
      for (; end > start; end--) {
        id = vocab.get((start ? "##" : "") + word.slice(start, end));
        if (id !== undefined) break;
      }
      if (id === undefined) { pieces.length = 0; pieces.push(vocab.get("[UNK]")!); break; }
      pieces.push(id);
      start = end;
    }
    ids.push(...pieces);
  }
  return [vocab.get("[CLS]")!, ...ids.slice(0, 62), vocab.get("[SEP]")!];
}

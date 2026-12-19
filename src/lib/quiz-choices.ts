function shuffleIndices(length: number) {
  const indices = Array.from({ length }, (_, index) => index);

  for (let i = indices.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [indices[i], indices[j]] = [indices[j], indices[i]];
  }

  return indices;
}

export function shuffleSingleAnswerChoices<
  T extends { choices: string[]; correct_answer: number },
>(question: T) {
  if (!Array.isArray(question.choices) || question.choices.length !== 4) {
    return question;
  }

  const newOrder = shuffleIndices(question.choices.length);
  return {
    ...question,
    choices: newOrder.map((oldIndex) => question.choices[oldIndex]),
    correct_answer: newOrder.indexOf(question.correct_answer),
  };
}

export function shuffleMultipleSelectChoices<
  T extends { choices: string[]; correct_answers: number[] },
>(question: T) {
  if (!Array.isArray(question.choices) || question.choices.length !== 4) {
    return question;
  }

  const newOrder = shuffleIndices(question.choices.length);
  const remappedCorrect = question.correct_answers
    .map((oldIndex) => newOrder.indexOf(oldIndex))
    .filter((index) => index >= 0)
    .sort((a, b) => a - b);

  return {
    ...question,
    choices: newOrder.map((oldIndex) => question.choices[oldIndex]),
    correct_answers: remappedCorrect,
  };
}

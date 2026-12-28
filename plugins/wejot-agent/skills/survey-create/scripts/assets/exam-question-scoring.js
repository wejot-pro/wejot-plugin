/* Pure exam grading. Values are canonical option ordinals, never display labels. */
function scoreExamQuestions(rules, answers) {
  var totalCents = 0, maxScore = 0, scores = {};
  Object.keys(rules).forEach(function (uuid) {
    var r = rules[uuid], raw = answers[uuid];
    if (raw == null) raw = [];
    if (!Array.isArray(raw)) throw new Error('Invalid answer array for ' + r.code);
    var selected = [];
    raw.forEach(function (item) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) throw new Error('Invalid option answer for ' + r.code);
      if (item.selected === false) return;
      var v = item.value;
      if (typeof v !== 'string' && typeof v !== 'number') throw new Error('Invalid option value for ' + r.code);
      v = String(v);
      if (r.options.indexOf(v) < 0) throw new Error('Unknown option ' + v + ' for ' + r.code);
      if (selected.indexOf(v) < 0) selected.push(v);
    });
    if (r.type === '8' && selected.length > 1) throw new Error('Multiple answers for RADIO ' + r.code);
    var correct = r.correctOptions;
    var wrong = selected.some(function (v) { return correct.indexOf(v) < 0; });
    var cents = 0;
    if (!wrong && selected.length) {
      if (selected.length === correct.length) cents = r.maxScore * 100;
      else if (r.method === 'partialNoWrong') {
        // Integer quotient/remainder implements round-half-up without float tails.
        var numerator = r.maxScore * 100 * selected.length;
        cents = Math.floor(numerator / correct.length);
        if ((numerator % correct.length) * 2 >= correct.length) cents++;
      }
    }
    scores[uuid] = cents / 100;
    totalCents += cents;
    maxScore += r.maxScore;
  });
  return {score: totalCents / 100, maxScore: maxScore, questions: scores};
}

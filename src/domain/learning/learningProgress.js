function learningProgress(completed, total) {
  return { completed, total, percent: total === 0 ? 0 : Math.round(completed * 100 / total) };
}

module.exports = learningProgress;

/** The eligibility criteria of the spaced-repetition review where Exclude highlighting marked the topic itself (#118.5). */
export const SPACED_REPETITION_QUESTION =
  'Among university students, does spaced-repetition practice improve examination performance compared with massed study?'

export const SPACED_REPETITION_CRITERIA = [
  {
    include: ['University, college, or tertiary-education students', 'Undergraduate or postgraduate learners', 'Students in any academic discipline'],
    exclude: ['School-age pupils (primary or secondary education)', 'Adult learners or professionals in non-university training',
      'Participants who are not students (e.g., patients, employees)'],
  },
  {
    include: ['Study conditions with repetitions distributed over time (spacing)',
      'Spaced retrieval practice or distributed practice with defined inter-study intervals',
      'Spacing delivered by software, flashcards, or instructor-scheduled sessions'],
    exclude: ['Single-session or massed practice as the intervention', 'Repetition with no temporal spacing manipulation',
      'Spacing studied only as an outcome or as a non-educational variable (e.g., animal or lab memory tasks without students)'],
  },
  {
    include: ['Massed, blocked, or cramming-style study as the control or comparison condition',
      'Conditions where repetitions occur back-to-back or within one session'],
    exclude: ['No comparison condition at all',
      'A comparison with a different active strategy (e.g., retrieval vs. re-reading) where massed study is not the comparator',
      'Comparisons of spaced practice against no study'],
  },
  {
    include: ['Scores on course exams, final exams, or standardized tests', 'Performance on quizzes or assessments of retention of studied material',
      'Delayed or immediate test performance on the studied content'],
    exclude: ['Only self-reported confidence or perceived learning', 'Outcomes unrelated to test performance (e.g., attitudes, time on task only)',
      'Laboratory recall of nonsense or unrelated word lists without an academic context'],
  },
  {
    include: ['Randomized controlled trials', 'Non-randomized controlled or quasi-experimental studies with a concurrent comparison group',
      'Within-subject crossover experiments comparing spaced and massed conditions'],
    exclude: ['Narrative reviews, opinion pieces, commentaries, and editorials', 'Case reports and qualitative-only studies',
      'Studies without a spaced-versus-massed comparison', 'Conference abstracts without extractable outcome data (if the protocol excludes them)'],
  },
]

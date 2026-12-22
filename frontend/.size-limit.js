// FI7. One entry, so the JS and CSS share one total. Fonts aren't matched.
// Every chunk counts, which is right while there are no lazy routes. Once there are, list only the files index.html
// loads (the entry script, its modulepreloads and the stylesheet), or lazy chunks will use up the budget.
export default [
  {
    name: 'First route, JS + CSS',
    path: ['dist/assets/*.js', 'dist/assets/*.css'],
    gzip: true,
    limit: '180 kB',
  },
];

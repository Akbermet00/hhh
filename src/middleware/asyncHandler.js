// Express 4 не ловит ошибки в async-обработчиках сам — передаём их в общий обработчик
module.exports = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

const { Joi, uuid, text } = require('./common');

const lessonBodySchema = Joi.object({
  title: text(3, 180).required(),
  position: Joi.number().integer().min(1).max(1000).required(),
  durationMinutes: Joi.number().integer().min(1).max(1440).required(),
  // Материал хранится и выводится как обычный текст, а не исполняемый HTML.
  content: text(20, 20000).required(),
  resourceUrl: Joi.string().uri({ scheme: ['https'] }).max(2048).allow(null).default(null),
}).required();

const assessmentBodySchema = Joi.object({
  title: text(3, 180).required(),
  passingScore: Joi.number().integer().min(50).max(100).required(),
  maxAttempts: Joi.number().integer().min(1).max(10).required(),
  published: Joi.boolean().required(),
  questions: Joi.array().items(Joi.object({
    id: uuid.lowercase().required(),
    prompt: text(5, 2000).required(),
    options: Joi.array().items(Joi.object({
      id: uuid.lowercase().required(),
      text: text(1, 500).required(),
    })).min(2).max(6).unique('id').required(),
    correctOptionId: uuid.lowercase().required(),
  })).min(1).max(30).unique('id').required(),
}).required();

const assessmentSubmissionSchema = Joi.object({
  answers: Joi.array().items(Joi.object({
    questionId: uuid.lowercase().required(),
    optionId: uuid.lowercase().required(),
  })).min(1).max(30).unique('questionId').required(),
}).required();

module.exports = { lessonBodySchema, assessmentBodySchema, assessmentSubmissionSchema };

import {
	pgTable,
	uuid,
	text,
	boolean,
	integer,
	timestamp,
	uniqueIndex
} from 'drizzle-orm/pg-core';

export const polls = pgTable('polls', {
	id: uuid('id').primaryKey().defaultRandom(),
	title: text('title').notNull(),
	adminSecret: text('admin_secret').notNull(),
	brandColor: text('brand_color').default('#6366f1'),
	status: text('status').default('open').notNull(),
	expiresAt: timestamp('expires_at', { withTimezone: true }),
	maxVotes: integer('max_votes'),
	allowComments: boolean('allow_comments').default(true),
	activeQuestionIndex: integer('active_question_index').default(0).notNull(),
	createdAt: timestamp('created_at', { withTimezone: true }).defaultNow()
});

export const questions = pgTable('questions', {
	id: uuid('id').primaryKey().defaultRandom(),
	pollId: uuid('poll_id')
		.notNull()
		.references(() => polls.id, { onDelete: 'cascade' }),
	text: text('text').notNull(),
	allowMulti: boolean('allow_multi').default(false),
	orderIndex: integer('order_index').notNull()
});

export const options = pgTable('options', {
	id: uuid('id').primaryKey().defaultRandom(),
	questionId: uuid('question_id')
		.notNull()
		.references(() => questions.id, { onDelete: 'cascade' }),
	text: text('text').notNull(),
	orderIndex: integer('order_index').notNull()
});

export const votes = pgTable(
	'votes',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		pollId: uuid('poll_id')
			.notNull()
			.references(() => polls.id),
		questionId: uuid('question_id')
			.notNull()
			.references(() => questions.id),
		optionId: uuid('option_id')
			.notNull()
			.references(() => options.id),
		voterTokenHash: text('voter_token_hash').notNull(),
		createdAt: timestamp('created_at', { withTimezone: true }).defaultNow()
	},
	(t) => [uniqueIndex('votes_dedup_idx').on(t.voterTokenHash, t.questionId, t.optionId)]
);

export const comments = pgTable(
	'comments',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		pollId: uuid('poll_id')
			.notNull()
			.references(() => polls.id, { onDelete: 'cascade' }),
		voterTokenHash: text('voter_token_hash').notNull(),
		body: text('body').notNull(),
		createdAt: timestamp('created_at', { withTimezone: true }).defaultNow()
	},
	(t) => [uniqueIndex('comments_voter_poll_idx').on(t.voterTokenHash, t.pollId)]
);

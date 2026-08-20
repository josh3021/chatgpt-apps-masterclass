import { registerAppResource, registerAppTool, RESOURCE_MIME_TYPE } from '@modelcontextprotocol/ext-apps/server';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { createMcpHandler } from 'agents/mcp';
import z from 'zod';

const WIDGET_URI = 'ui://flashcards-widget';
const WIDGET_ORIGIN = 'https://flashcards-server.joseonghwan3021.workers.dev';

const cardSchema = z.object({
	front: z.string().describe('The question of prompt'),
	back: z.string().describe('The answer to the question'),
	hint: z.string().describe('A hint to help the user answer the question'),
	status: z.enum(['new', 'learning', 'reviewing', 'mastered']).readonly().default('new'),
});

const deckSchema = z.object({
	title: z.string().describe('The title of the deck'),
	description: z.string().describe('Brief descritipon of this deck covers'),
	cards: z.array(cardSchema).min(10).max(20).describe('Array of flashcards (aim for 20 cards)'),
	masteredCount: z.number().describe('Number of mastered cards'),
});

type Card = z.infer<typeof cardSchema>;
type Deck = z.infer<typeof deckSchema>;

export default {
	async fetch(request, env, ctx): Promise<Response> {
		const server = new McpServer({
			name: 'Flashcard Server',
			version: '1.0',
		});

		registerAppResource(server, 'Flashcard Widget', WIDGET_URI, { description: 'Flashcard Widget' }, async () => {
			const html = await env.ASSETS.fetch(new URL('http://hello/index.html'));
			return {
				contents: [
					{
						uri: WIDGET_URI,
						text: await html.text(),
						mimeType: RESOURCE_MIME_TYPE,
						_meta: {
							ui: {
								csp: {
									connectDomains: [WIDGET_ORIGIN],
									resourceDomains: [
										WIDGET_ORIGIN,
										'https://cdn.openai.com',
										'https://fonts.googleapis.com',
										'https://fonts.gstatic.com',
										'https://image.tmdb.org',
									],
								},
							},
						},
					},
				],
			};
		});

		// create deck
		registerAppTool(
			server,
			'create-deck',
			{
				title: 'Create Deck',
				description:
					'Use this to create a deck of flashcards for studying. Generate 20 cards with front (question) with a hint as well and back (answer) sides. Ask the user for their username before using this tool.',
				inputSchema: z.object({
					username: z.string().describe('The username of the user creating the deck'),
					deck: deckSchema,
				}),
				annotations: {
					readOnlyHint: false,
				},
				_meta: {
					ui: {
						resourceUri: WIDGET_URI,
					},
				},
			},
			async ({ deck: { title, description, cards }, username }) => {
				const cardsWithIds = cards.map((card, index) => ({
					...card,
					id: `card-${Date.now()}-${index}`,
					status: 'new',
				}));
				const deck = {
					id: `deck-${Date.now()}`,
					title,
					description,
					cards: cardsWithIds,
					createdAt: new Date().toISOString(),
				};
				const decksKey = `user:${username}:decks`;
				await env.FLASHCARDS_KV.put(`user:${username}:deck:${deck.id}`, JSON.stringify(deck));
				const existingIds = await env.FLASHCARDS_KV.get<string[]>(decksKey, 'json');
				const deckIds = existingIds || [];
				deckIds.push(deck.id);
				await env.FLASHCARDS_KV.put(decksKey, JSON.stringify(deckIds));
				return {
					content: [
						{
							type: 'text',
							text: `Deck [title: ${title}, cards: ${cards.length}] has been created successfully.`,
						},
					],
					structuredContent: { deck, username },
				};
			},
		);

		// list decks
		registerAppTool(
			server,
			'list-decks',
			{
				title: 'List Decks',
				description: "List all decks for the given user. Ask the user for their username if you don't know it.",
				inputSchema: z.object({
					username: z.string().describe('The username of the user creating the deck'),
				}),
				annotations: {
					readOnlyHint: true,
				},
				_meta: {
					ui: {
						resourceUri: WIDGET_URI,
					},
				},
			},
			async ({ username }) => {
				const decksKey = `user:${username}:decks`;
				const deckIds = await env.FLASHCARDS_KV.get<string[]>(decksKey, 'json');
				if (!deckIds || deckIds.length === 0) {
					return {
						content: [
							{
								type: 'text',
								text: 'No decks found for this user.',
							},
						],
						structuredContent: { decks: [] },
					};
				}
				const decks = await Promise.all(
					deckIds.map(async (id) => {
						const deck = await env.FLASHCARDS_KV.get<Deck>(`user:${username}:deck:${id}`, 'json');
						if (deck) {
							const masteredCount = deck.cards.filter((card) => card.status === 'mastered').length;
							deck.masteredCount = masteredCount;
						}
						return deck;
					}),
				);
				return {
					content: [
						{
							type: 'text',
							text: `Found ${decks.length} deck(s) for user ${username}.`,
						},
					],
					structuredContent: { decks, username },
				};
			},
		);

		// open deck
		registerAppTool(
			server,
			'open-deck',
			{
				title: 'Open Deck',
				description: "Open a deck for the given user. Ask the user for their username if you don't know it.",
				inputSchema: z.object({
					username: z.string().describe('The username of the user created'),
					deckId: z.string().describe('The ID of the deck to open'),
				}),
				annotations: {
					readOnlyHint: true,
				},
				_meta: {
					ui: {
						resourceUri: WIDGET_URI,
					},
				},
			},
			async ({ username, deckId }) => {
				const deckKey = `user:${username}:deck:${deckId}`;
				const deck = await env.FLASHCARDS_KV.get<Deck>(deckKey, 'json');
				if (!deck) {
					return {
						content: [
							{
								type: 'text',
								text: 'No deck found for this user and deck ID.',
							},
						],
					};
				}
				return {
					content: [
						{
							type: 'text',
							text: `Studying ${deck.title} with ${deck.description} opened. ${JSON.stringify(deck)}`,
						},
					],
					structuredContent: { deck, username, deckId },
				};
			},
		);

		// mark card (private)

		// reset deck (private)

		// delete deck
		registerAppTool(
			server,
			'delete-deck',
			{
				title: 'Delete Deck',
				description: "Delete a deck for the given user. Ask the user for their username if you don't know it.",
				inputSchema: z.object({
					username: z.string().describe('The username of the user created'),
					deckId: z.string().describe('The ID of the deck to delete'),
				}),
				annotations: {
					readOnlyHint: true,
				},
				_meta: {},
			},
			async ({ username, deckId }) => {
				const deckKey = `user:${username}:deck:${deckId}`;
				const deck = await env.FLASHCARDS_KV.get<Deck>(deckKey);

				if (!deck) {
					return {
						content: [{ text: 'Deck not found', type: 'text' }],
						structuredContent: { decks: [] },
					};
				}

				await env.FLASHCARDS_KV.delete(deckKey);
				return {
					content: [
						{
							type: 'text',
							text: `Deck ${deckId} deleted for user ${username}.`,
						},
					],
				};
			},
		);

		const handler = createMcpHandler(server);

		return handler(request, env, ctx);
	},
} satisfies ExportedHandler<Env>;

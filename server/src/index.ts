import { registerAppResource, registerAppTool, RESOURCE_MIME_TYPE } from '@modelcontextprotocol/ext-apps/server';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { createMcpHandler } from 'agents/mcp';
import z from 'zod';

const WIDGET_URI = 'ui://flashcards-widget';
const WIDGET_ORIGIN = 'https://flashcards-server.joseonghwan3021.workers.dev';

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
					title: z.string().describe('The title of the deck'),
					description: z.string().describe('Brief descritipon of this deck covers'),
					cards: z
						.array(
							z.object({
								front: z.string().describe('The question of prompt'),
								back: z.string().describe('The answer to the question'),
								hint: z.string().describe('A hint to help the user answer the question'),
							}),
						)
						.min(10)
						.max(20)
						.describe('Array of flashcards (aim for 20 cards)'),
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
			async ({ title, description, cards, username }) => {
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

		// open deck

		// mark card (private)

		// reset deck (private)

		// delete deck

		const handler = createMcpHandler(server);

		return handler(request, env, ctx);
	},
} satisfies ExportedHandler<Env>;

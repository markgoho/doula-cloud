export interface Message {
	messageId: string;
	senderType: 'staff' | 'client';
	senderId: string;
	senderName: string;
	body: string;
	attachmentFilename?: string;
	attachmentContentType?: string;
	createdAt: string;
	/**
	 * The version of a Doula's picture, which only a Client's read carries.
	 */
	senderPicture?: string;
}

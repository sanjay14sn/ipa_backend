import { Injectable, Logger } from "@nestjs/common";
import { OnEvent } from "@nestjs/event-emitter";
import { CompetitionCreatedEvent } from "./competition-created.event";
import { MailService } from "../../../../infrastructure/mail/mail.service";
import { Franchisee } from "../../../partner-identity/infrastructure/persistence/franchisee.model";

@Injectable()
export class CompetitionsListener {
  private readonly logger = new Logger(CompetitionsListener.name);

  constructor(private readonly mailService: MailService) {}

  @OnEvent("competition.created")
  async handleCompetitionCreatedEvent(event: CompetitionCreatedEvent) {
    this.logger.log(`Received competition.created event for ${event.title}`);
    
    // Fetch all active franchisees to send the alert
    // The Franchisee model holds email.
    const franchisees = await Franchisee.findAll({
      attributes: ["email"],
      where: {
        // Ideally filter by active status if available
      }
    });

    const emails = franchisees.map(f => f.email).filter(Boolean);
    
    if (emails.length === 0) return;

    const subject = `New Competition Alert: ${event.title}`;
    const html = `
      <h2>A new competition has been announced!</h2>
      <p><strong>${event.title}</strong> is now open for registration.</p>
      <ul>
        <li>Base Fee: ₹${event.baseFee}</li>
        <li>Closing Date: ${event.closingDate.toLocaleDateString()}</li>
      </ul>
      <p>Please log in to your Franchisee portal to set your markup and start registering students.</p>
    `;

    // Send emails in batches or one by one
    for (const email of emails) {
      if (email) {
        await this.mailService.sendMail(email, subject, html).catch(err => {
          this.logger.error(`Failed to send competition alert to ${email}`, err);
        });
      }
    }
  }
}

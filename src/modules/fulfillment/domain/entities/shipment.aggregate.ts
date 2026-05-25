import { ShipmentStatus } from "@shared/enums/domain.enums";
import { ErrorException } from "@shared/errors/error-exception";

export type ShipmentProps = {
  id?: number;
  orderId: number;
  franchiseId: string;
  franchiseeId: number;
  status: ShipmentStatus;
  dcPdfPath?: string | null;
  trackingNumber?: string | null;
  carrier?: string | null;
  notes?: string | null;
  verifiedBy?: string | null;
  verifiedAt?: Date | null;
  shippedBy?: string | null;
  shippedAt?: Date | null;
  deliveredAt?: Date | null;
  cancelledAt?: Date | null;
};

export class ShipmentAggregate {
  constructor(private readonly props: ShipmentProps) {}

  static create(props: Omit<ShipmentProps, "id">) {
    if (!props.orderId) {
      throw new ErrorException("BAD_REQUEST", "Shipment orderId is required");
    }
    return new ShipmentAggregate(props);
  }

  withId(id: number) {
    return new ShipmentAggregate({ ...this.props, id });
  }

  verify(verifiedBy: string) {
    return new ShipmentAggregate({
      ...this.props,
      status: ShipmentStatus.VERIFIED,
      verifiedBy,
      verifiedAt: new Date(),
    });
  }

  ship(shippedBy: string, trackingNumber?: string, carrier?: string) {
    if (this.props.status === ShipmentStatus.SHIPPED) {
      throw new ErrorException(
        "INVALID_OPERATION",
        "Shipment is already shipped",
      );
    }
    return new ShipmentAggregate({
      ...this.props,
      status: ShipmentStatus.SHIPPED,
      shippedBy,
      shippedAt: new Date(),
      trackingNumber: trackingNumber ?? this.props.trackingNumber ?? null,
      carrier: carrier ?? this.props.carrier ?? null,
    });
  }

  deliver() {
    if (this.props.status === ShipmentStatus.DELIVERED) {
      throw new ErrorException(
        "INVALID_OPERATION",
        "Shipment is already delivered",
      );
    }
    return new ShipmentAggregate({
      ...this.props,
      status: ShipmentStatus.DELIVERED,
      deliveredAt: new Date(),
    });
  }

  cancel() {
    if (this.props.status === ShipmentStatus.CANCELLED) {
      throw new ErrorException("BAD_REQUEST", "Shipment is already cancelled");
    }
    if (
      this.props.status === ShipmentStatus.SHIPPED ||
      this.props.status === ShipmentStatus.DELIVERED
    ) {
      throw new ErrorException(
        "INVALID_STATE",
        "Shipment cannot be cancelled after shipping has started",
      );
    }
    return new ShipmentAggregate({
      ...this.props,
      status: ShipmentStatus.CANCELLED,
      cancelledAt: new Date(),
    });
  }

  toProps(): ShipmentProps {
    return { ...this.props };
  }
}

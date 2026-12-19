// Must match the CHECK constraints on shipments.regime / consignment_type
// (backend/schema.sql) and read_shipment_classification() in manager_api.php.
export const REGIMES = ['Import', 'Export', 'Warehousing', 'Transit', 'Freezones'];
export const CONSIGNMENT_TYPES = ['Vehicles', 'General Goods'];

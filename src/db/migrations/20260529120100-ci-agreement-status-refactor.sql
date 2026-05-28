UPDATE ci_agreements SET status = 'Approved' WHERE status IN ('PendingCISignature', 'PendingFranchiseeSignature');
UPDATE ci_agreements SET status = 'Valid'    WHERE status = 'Signed';
UPDATE ci_agreements SET status = 'Void'     WHERE status = 'Expired';
-- 'Void' rows remain unchanged

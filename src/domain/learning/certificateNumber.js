function certificateNumber(issuedAt, id) {
  return `CERT-${issuedAt.getUTCFullYear()}-${id.replaceAll('-', '').slice(0, 10).toUpperCase()}`;
}

module.exports = certificateNumber;

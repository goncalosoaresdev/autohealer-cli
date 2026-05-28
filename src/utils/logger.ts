export function info(message: string): void {
  console.log(message);
}

export function success(message: string): void {
  console.log(`✓ ${message}`);
}

export function failure(message: string): void {
  console.error(`✗ ${message}`);
}

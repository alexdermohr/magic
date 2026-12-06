#!/usr/bin/env bash
# Shared native/WebImage closed-world metadata for the Forge harness.
set -euo pipefail
jar_bin="$1"
jar="$2"
output="$3"
{
  "$jar_bin" --list --file "$jar" \
    | grep -E '^forge/.*\.class$' \
    | grep -vE '^forge/harness/(protocol|host)/' \
    | sed 's#\.class$##; s#/#.#g' \
    | awk '{
        fields = ($0 ~ /^forge\.(game\.|trackable\.|card\.CardType)/ ||
                  $0 ~ /^forge\.util\.(collect\.FCollection(\$EmptyFCollection)?|storage\.StorageBase|storage\.StorageReaderBase|storage\.StorageReaderRecursiveFolderWithUserFolder)$/)
        print $0 "\t\"allDeclaredConstructors\":true" (fields ? ",\"allDeclaredFields\":true" : "")
      }'
  "$jar_bin" --list --file "$jar" \
    | grep -E '^forge/harness/(protocol|host)/[^/]+\.class$' \
    | sed 's#\.class$##; s#/#.#g' \
    | sed 's/$/\t"allDeclaredFields":true,"allDeclaredConstructors":true,"allDeclaredMethods":true/'
} | sort -u \
  | awk -F'\t' 'BEGIN{print "["} {if(NR>1)printf ",\n"; printf "  {\"name\":\"%s\",%s}", $1, $2} END{print "\n]"}' \
  > "$output"

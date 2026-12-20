Feature: Plan a change with Pi
  Scenario: Review a living brief and send a comment
    Given Pi is ready to discuss an export plan
    When I open Pi Web UI
    And I send "/plan Offline export"
    Then I can read the export brief and its diagram outside my project
    When I replace the brief from an external editor
    Then I see the new scope without reloading
    When I comment on the new scope and send it to Pi
    Then Pi receives the quoted scope and my comment

  Scenario: Ask for a revision before starting work
    Given Pi is ready to request plan approval
    When I open Pi Web UI
    And I send "/plan Offline export"
    And I request an export revision
    Then the revised brief and a fresh approval request appear
    When I approve the first available plan
    Then Pi starts the revised plan

  Scenario: Approve an earlier plan with the same title
    Given Pi is ready to request plan approval
    When I open Pi Web UI
    And I send "/plan Offline export"
    And I start another plan with the same title
    And I reload Pi Web UI
    Then I can reopen the first document
    When I approve the first available plan
    Then only the first plan is approved
